import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";

/** The confirmation also reports the voucher it posted (the declared type names only the operation). */
type ConfirmedSackIntake = Awaited<ReturnType<typeof confirmSackIntake>> & { voucherId: number | null };
import { db } from "../server/db";
import {
  saveSackIntakeDraft,
  getSackIntake,
  listSackIntakes,
  discardSackIntakeDraft,
  listFactorySackReservations,
} from "../server/services/retail/retailSackIntakeDraft";

describe("Retail Sack Management intake lifecycle", () => {
  it("saves and reopens an unposted draft, handles retries and preserves discard history", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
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
      const first = await saveSackIntakeDraft(w.companyId, w.userId, input);
      expect(first).toMatchObject({ status: "draft", totalCost: "200", voucherId: null, version: 0, replayed: false });
      expect(await saveSackIntakeDraft(w.companyId, w.userId, input)).toMatchObject({
        operationId: first.operationId,
        replayed: true,
      });
      await expect(saveSackIntakeDraft(w.companyId, w.userId, { ...input, totalCost: "201" })).rejects.toThrow(
        /different sack details/
      );
      await expect(
        saveSackIntakeDraft(w.companyId, w.userId, { ...input, idempotencyKey: w.tag + "-other" })
      ).rejects.toThrow(/already has an intake/);
      expect(await getSackIntake(w.companyId, first.operationId)).toMatchObject({
        sackReference: input.sackReference,
        status: "draft",
      });
      expect((await listSackIntakes(w.companyId, {})).rows).toHaveLength(1);
      await expect(
        discardSackIntakeDraft(w.companyId, first.operationId, w.userId, { expectedVersion: 2 })
      ).rejects.toThrow(/changed/);
      expect(
        await discardSackIntakeDraft(w.companyId, first.operationId, w.userId, { expectedVersion: 0 })
      ).toMatchObject({ status: "discarded", version: 1 });
      expect(
        await discardSackIntakeDraft(w.companyId, first.operationId, w.userId, { expectedVersion: 0 })
      ).toMatchObject({ replayed: true });
      expect(await getSackIntake(w.companyId, first.operationId)).toMatchObject({ status: "discarded" });
      const second = await saveSackIntakeDraft(w.companyId, w.userId, { ...input, idempotencyKey: w.tag + "-second" });
      expect(second.operationId).not.toBe(first.operationId);
      expect((await w.q("SELECT COUNT(*)::int AS n FROM vouchers WHERE company_id=$1", [w.companyId]))[0].n).toBe(0);
      expect(
        (await w.q("SELECT COUNT(*)::int AS n FROM retail_variant_inventory WHERE company_id=$1", [w.companyId]))[0].n
      ).toBe(0);
    }));
  it("uses the reserved Factory source price and releases it only after an unposted discard", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Factory supplier','') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const factoryCompanyId = await w.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'factory','USD') RETURNING id",
        [w.tag + "F"]
      );
      const meta = {
        factoryCompanyId,
        retailCompanyId: w.companyId,
        supplierId,
        receivingLocationId: w.locationId,
        sourceClaimId: 123,
        baleReference: w.tag + "-B",
        goodsCost: "200.00",
        sourceFingerprint: "a".repeat(64),
        orderId: 1,
        dispatchId: 2,
        baleId: 3,
        financialId: 4,
        revision: 1,
      };
      // This fixture tests the receiving-side draft, not the Phase 1 source claim.
      const reservationId = await w.one(
        "INSERT INTO retail_stock_operations(company_id,operation_type,idempotency_key,reference_id,created_by,metadata) VALUES($1,'sack_source_reservation',$2,$3,$4,$5::jsonb) RETURNING id",
        [w.companyId, w.tag + "-reservation", meta.baleReference, w.userId, JSON.stringify(meta)]
      );
      expect(await listFactorySackReservations(w.companyId)).toHaveLength(1);
      const input = { sourceType: "factory", idempotencyKey: w.tag + "-factory-intake", reservationId };
      const draft = await saveSackIntakeDraft(w.companyId, w.userId, input);
      expect(draft).toMatchObject({
        totalCost: "200.00",
        supplierId,
        locationId: w.locationId,
        sourceType: "factory",
        status: "draft",
      });
      expect(await listFactorySackReservations(w.companyId)).toHaveLength(0);
      await expect(
        saveSackIntakeDraft(w.companyId, w.userId, { ...input, idempotencyKey: w.tag + "-repeat" })
      ).rejects.toThrow(/already has a sack intake/);
      await discardSackIntakeDraft(w.companyId, draft.operationId, w.userId, { expectedVersion: 0 });
      expect(await listFactorySackReservations(w.companyId)).toHaveLength(1);
      expect(await getSackIntake(factoryCompanyId, draft.operationId)).toBeNull();
    }));
  it("confirms one pending inventory asset and supplier credit, preserves sack ID, and never creates sellable inventory", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const invoiceDate = await db.transaction((tx) => companyBusinessDate(w.companyId, tx));
      const input = {
        sourceType: "external",
        idempotencyKey: w.tag + "-confirm-intake",
        supplierId,
        locationId: w.locationId,
        sackReference: w.tag + "-B",
        invoiceReference: w.tag + "-INV",
        invoiceDate,
        currency: "USD",
        exchangeRate: "1",
        totalCost: "200",
      };
      const draft = await saveSackIntakeDraft(w.companyId, w.userId, input);
      const actor = { userId: w.userId };
      await expect(
        confirmSackIntake(w.companyId, draft.operationId, actor, { expectedVersion: 1, confirmNewPayable: true })
      ).rejects.toThrow(/changed/);
      const confirmed = (await confirmSackIntake(w.companyId, draft.operationId, actor, {
        expectedVersion: 0,
        confirmNewPayable: true,
      })) as ConfirmedSackIntake;
      expect(confirmed).toMatchObject({
        operationId: draft.operationId,
        status: "pending",
        baseTotal: "200.000000",
        version: 1,
        replayed: false,
      });
      expect(confirmed.voucherId).not.toBeNull();
      const entries = await w.q<{
        supplier_id: number | null;
        debit_amount: string;
        credit_amount: string;
        code: string | null;
      }>(
        "SELECT e.supplier_id,e.debit_amount,e.credit_amount,a.code FROM voucher_entries e LEFT JOIN ledger_accounts a ON a.id=e.ledger_account_id WHERE e.voucher_id=$1 ORDER BY e.id",
        [confirmed.voucherId]
      );
      expect(entries).toHaveLength(2);
      expect(entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: "RETAIL-PENDING-SACK", debit_amount: "200.00" }),
          expect.objectContaining({ supplier_id: supplierId, credit_amount: "200.00" }),
        ])
      );
      expect(
        await confirmSackIntake(w.companyId, draft.operationId, actor, { expectedVersion: 0, confirmNewPayable: true })
      ).toMatchObject({ voucherId: confirmed.voucherId, replayed: true });
      expect(await saveSackIntakeDraft(w.companyId, w.userId, input)).toMatchObject({
        operationId: draft.operationId,
        status: "pending",
        replayed: true,
      });
      expect(
        (
          await w.q("SELECT COUNT(*)::int AS n FROM vouchers WHERE company_id=$1 AND voucher_number=$2", [
            w.companyId,
            `RETAIL-SACK-${draft.operationId}`,
          ])
        )[0].n
      ).toBe(1);
      expect(
        (await w.q("SELECT COUNT(*)::int AS n FROM retail_variant_inventory WHERE company_id=$1", [w.companyId]))[0].n
      ).toBe(0);
      await expect(
        discardSackIntakeDraft(w.companyId, draft.operationId, w.userId, { expectedVersion: 1 })
      ).rejects.toThrow();
    }));
});
