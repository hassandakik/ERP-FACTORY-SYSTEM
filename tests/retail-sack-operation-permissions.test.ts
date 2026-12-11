import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../server/db";
import { hasCashRoleTx } from "../server/services/retail/retail-sack-custody/factorySackSettlementEvidence";
import { requireAuthorizedSackPairTx } from "../server/services/retail/retail-sack-custody/factoryRetailSackPair";
import { runWithCompanyRequestRuntimeContext } from "../server/services/security/companyRequestRuntimeContext";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const intake = "/api/retail/sack-intake";
const inventory = "/api/retail/sack-location-inventory";
const offload = "/api/retail/sack-offload";

function setOwnerGrant(world: FactoryWorld, companyId: number, key: string, enabled: boolean) {
  return world.q(
    `INSERT INTO role_feature_permissions(company_id,role,feature_key,enabled)
     VALUES ($1,'Owner',$2,$3) ON CONFLICT(company_id,role,feature_key)
     DO UPDATE SET enabled=EXCLUDED.enabled`,
    [companyId, key, enabled]
  );
}

afterEach(() => vi.unstubAllEnvs());

describe("Online Retail sack operation permissions", () => {
  it("checks intake costs, stock transfer, voucher and export grants independently on the next request", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      await w.setRole("Owner");
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const input = {
        sourceType: "external",
        idempotencyKey: w.tag + "-intake",
        supplierId,
        locationId: w.locationId,
        sackReference: w.tag + "-SACK",
        invoiceReference: w.tag + "-INV",
        invoiceDate: "2026-06-01",
        currency: "USD",
        totalCost: "200",
        exchangeRate: "1",
      };
      for (const flag of ["CONFIRMATION", "SUBMISSION", "REVERSAL"]) {
        vi.stubEnv("RETAIL_SACK_" + flag + "_ENABLED", "true");
      }
      const created = await w.agent.post(intake).send(input);
      expect(created.status, created.text).toBe(201);
      const receipt = intake + "/" + created.body.operationId;
      const capabilities = async () => {
        const res = await w.agent.get(receipt);
        expect(res.status, res.text).toBe(200);
        return res.body;
      };

      expect(await capabilities()).toMatchObject({
        confirmationAvailable: true,
        submissionAvailable: true,
        reversalAvailable: true,
      });
      await setOwnerGrant(w, w.companyId, "fld_cost_price", false);
      for (const endpoint of [
        intake,
        receipt,
        receipt + "/allocation",
        receipt + "/offloads",
        intake + "/factory-candidates",
        intake + "/reservations",
        inventory,
        inventory + "/options",
        inventory + "/export",
        offload + "/preview",
      ]) {
        expect((await w.agent.get(endpoint)).status, endpoint).toBe(403);
      }
      expect((await w.agent.post(intake).send(input)).status).toBe(403);
      await setOwnerGrant(w, w.companyId, "fld_cost_price", true);

      for (const key of ["act_create_voucher", "mod_accounting"]) {
        await setOwnerGrant(w, w.companyId, key, false);
        expect(await capabilities()).toMatchObject({
          confirmationAvailable: false,
          submissionAvailable: false,
          reversalAvailable: false,
        });
        for (const suffix of [
          "confirm",
          "submit",
          "reverse",
          "factory-payment",
          "factory-payment/1/reverse",
          "factory-correction",
        ]) {
          expect((await w.agent.post(receipt + "/" + suffix).send({})).status, suffix).toBe(403);
        }
        if (key === "mod_accounting") {
          expect((await w.agent.get(receipt + "/factory-reconciliation")).status).toBe(403);
        }
        await setOwnerGrant(w, w.companyId, key, true);
      }
      await setOwnerGrant(w, w.companyId, "act_transfer_stock", false);
      expect((await w.agent.get(offload + "/preview")).status).toBe(403);
      expect((await w.agent.post(offload).send({})).status).toBe(403);
      expect((await w.agent.get(inventory)).status).toBe(200);

      await setOwnerGrant(w, w.companyId, "exp_excel", false);
      expect((await w.agent.get(inventory)).status).toBe(200);
      expect((await w.agent.get(inventory + "/export")).status).toBe(403);
      await setOwnerGrant(w, w.companyId, "act_import_data", false);
      expect((await w.agent.post(receipt + "/discard").send({ expectedVersion: 0 })).status).toBe(403);
      expect((await w.agent.post(receipt + "/contents").send({})).status).toBe(403);
      expect((await w.agent.get(intake)).status).toBe(403);
      expect(
        await w.q(
          "SELECT operation_type, metadata->>'status' AS status FROM retail_stock_operations WHERE company_id=$1",
          [w.companyId]
        )
      ).toEqual([{ operation_type: "sack_intake_draft", status: "draft" }]);
      expect(await w.q("SELECT id FROM vouchers WHERE company_id=$1", [w.companyId])).toEqual([]);
    }));

  it("honors current membership, unrestricted location and financial role on subsequent requests", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      expect((await w.agent.get(intake)).status).toBe(200);
      expect((await w.agent.get(intake + "/1/factory-correction")).status).toBe(403);
      const receipt = { expectedVersion: 0 };
      for (const role of ["View Only", "Create Only", "Normal User", "Manager", "POS"]) {
        await w.setRole(role);
        expect((await w.agent.get(intake)).status, role).toBe(403);
        expect((await w.agent.post(intake + "/1/discard").send(receipt)).status, role).toBe(403);
      }
      await w.setRole("Owner");
      await w.q("UPDATE user_company_roles SET assigned_location_id=$3 WHERE user_id=$1 AND company_id=$2", [
        w.userId,
        w.companyId,
        w.locationId,
      ]);
      expect((await w.agent.get(intake)).status).toBe(403);
      expect((await w.agent.post(intake + "/1/discard").send(receipt)).status).toBe(403);
      expect((await w.agent.get(inventory + "/options")).status).toBe(403);
      expect((await w.agent.get(intake + "/1/factory-correction")).status).toBe(403);
      await w.q("DELETE FROM user_company_roles WHERE user_id=$1 AND company_id=$2", [w.userId, w.companyId]);
      expect((await w.agent.get(intake)).status).toBe(403);
    }));

  it("rechecks exact partner membership and the independent grants of each company", () =>
    withFactoryWorld(async (w) => {
      const retailCompanyId = await w.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'retail','USD') RETURNING id",
        [w.tag + "RT"]
      );
      await w.setRole("Owner");
      await w.q("INSERT INTO user_company_roles(user_id,company_id,role) VALUES($1,$2,'Owner')", [
        w.userId,
        retailCompanyId,
      ]);
      const trip = {
        retailCompanyId,
        factoryCompanyId: w.companyId,
        supplierId: 1,
        customerId: 1,
        orderId: 1,
        dispatchId: 1,
        financialId: 1,
        revision: 1,
        sourceFingerprint: "a".repeat(64),
      };
      const inspect = (required: string[]) =>
        runWithCompanyRequestRuntimeContext(
          {
            userId: w.userId,
            role: "Owner",
            companyId: retailCompanyId,
            authorizedCompanyIds: [w.companyId],
            method: "GET",
            path: intake + "/1/factory-reconciliation",
            developerBypass: false,
          },
          () =>
            runWithDatabaseScopeRuntimeContext(
              createTenantDatabaseScope(retailCompanyId, [w.companyId], "authorized-companies"),
              () =>
                db.transaction(async (tx) => {
                  await requireAuthorizedSackPairTx(tx, trip, required);
                  return hasCashRoleTx(tx, trip, w.userId);
                })
            )
        );
      const finance = ["fld_cost_price", "mod_accounting"];
      expect(await inspect(finance)).toBe(true);
      for (const companyId of [w.companyId, retailCompanyId]) {
        await setOwnerGrant(w, companyId, "act_create_voucher", false);
        expect(await inspect(finance)).toBe(false);
        await setOwnerGrant(w, companyId, "act_create_voucher", true);
        await setOwnerGrant(w, companyId, "mod_accounting", false);
        await expect(inspect(finance)).rejects.toThrow(/required sack permissions/);
        expect(await inspect(["fld_cost_price"])).toBe(false);
        await setOwnerGrant(w, companyId, "mod_accounting", true);
        await setOwnerGrant(w, companyId, "fld_cost_price", false);
        await expect(inspect(["fld_cost_price"])).rejects.toThrow(/required sack permissions/);
        await setOwnerGrant(w, companyId, "fld_cost_price", true);
      }
      await w.q("UPDATE user_company_roles SET assigned_location_id=$3 WHERE user_id=$1 AND company_id=$2", [
        w.userId,
        w.companyId,
        w.locationId,
      ]);
      await expect(inspect(finance)).rejects.toThrow(/unrestricted location/);
      await w.q("DELETE FROM user_company_roles WHERE user_id=$1 AND company_id=$2", [w.userId, w.companyId]);
      await expect(inspect(finance)).rejects.toThrow(/Administrative membership/);
    }));
});
