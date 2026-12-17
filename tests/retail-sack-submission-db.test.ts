import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { saveSackIntakeDraft, getSackIntake } from "../server/services/retail/retailSackIntakeDraft";
import { changeSackContents } from "../server/services/retail/change-sack-contents/changeSackContents";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";
import {
  previewSackSubmission,
  planSackSubmission,
  submitSackInputSchema,
} from "../server/services/retail/planSackSubmission";
import { submitPendingSack } from "../server/services/retail/submitPendingSack";
import { readSubmittedSack } from "../server/services/retail/retail-sack-custody/retailSackBatchModel";

const item = (name: string, quantity: number) => ({
  name,
  quantity,
  category: "Clothing",
  brand: "Other / No Brand",
  color: "Default",
  size: "One Size",
  sellingPrice: 5,
  sku: "",
  barcode: "",
  imageUrls: [],
});
const saved = {
  status: "pending",
  version: 3,
  supplierId: 1,
  locationId: 2,
  baseTotal: "200.000000",
  sackReference: "B1",
  invoiceDate: "2026-06-01",
  voucherId: 10,
  pendingAccountId: 11,
  contents: [
    { ...item("Shirt", 150), rowNumber: 2 },
    { ...item("Trouser", 50), rowNumber: 3 },
  ],
};

describe("Phase 4 allocation review", () => {
  it("allocates the original value and binds the reviewed company, sack, count and contents", () => {
    const first = planSackSubmission(1, 1, saved);
    expect(first).toMatchObject({ quantity: 200, averageCost: "1.000000", ledgerValue: "200.00" });
    expect(first.allocation.lines.map((line) => line.totalCost)).toEqual(["150.000000", "50.000000"]);
    expect(planSackSubmission(1, 1, saved).fingerprint).toBe(first.fingerprint);
    expect(planSackSubmission(2, 1, saved).fingerprint).not.toBe(first.fingerprint);
    expect(planSackSubmission(1, 2, saved).fingerprint).not.toBe(first.fingerprint);
    expect(planSackSubmission(1, 1, { ...saved, version: 4 }).fingerprint).not.toBe(first.fingerprint);
    expect(
      planSackSubmission(1, 1, { ...saved, contents: [{ ...saved.contents[0], quantity: 151 }, saved.contents[1]] })
        .fingerprint
    ).not.toBe(first.fingerprint);
    expect(() => planSackSubmission(1, 1, { ...saved, contents: [] })).toThrow();
    expect(
      submitSackInputSchema.safeParse({
        expectedVersion: 3,
        allocationFingerprint: first.fingerprint,
        confirmPhysicalCount: true,
        costPrice: 0,
      }).success
    ).toBe(false);
  });
  it("creates receiving inventory and one asset-only transfer, preserves the supplier credit and replays", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const date = await db.transaction((tx) => companyBusinessDate(w.companyId, tx));
      const actor = { userId: w.userId };
      const draft = await saveSackIntakeDraft(w.companyId, w.userId, {
        sourceType: "external",
        idempotencyKey: w.tag + "-sack4",
        supplierId,
        locationId: w.locationId,
        sackReference: w.tag + "-B",
        invoiceReference: w.tag + "-INV",
        invoiceDate: date,
        currency: "USD",
        totalCost: "200",
        exchangeRate: "1",
      });
      await changeSackContents(w.companyId, draft.operationId, w.userId, {
        kind: "append",
        source: "excel",
        expectedVersion: 0,
        requestId: w.tag + "-rows",
        fileDigest: "a".repeat(64),
        lines: [item("Shirt", 150), item("Trouser", 50)],
      });
      const pending = await confirmSackIntake(w.companyId, draft.operationId, actor, {
        expectedVersion: 1,
        confirmNewPayable: true,
      });
      if (!("voucherId" in pending)) throw new Error("Confirmed sack intake did not return a voucher");
      const plan = await previewSackSubmission(w.companyId, draft.operationId);
      expect(plan).toMatchObject({ quantity: 200, baseTotal: "200.000000", averageCost: "1.000000" });
      expect(
        (await w.q("SELECT count(*)::int n FROM retail_variant_inventory WHERE company_id=$1", [w.companyId]))[0].n
      ).toBe(0);
      await expect(
        submitPendingSack(w.companyId, draft.operationId, plan.version, actor, "0".repeat(64))
      ).rejects.toThrow(/allocation changed/);
      expect(
        (await w.q("SELECT count(*)::int n FROM retail_variant_inventory WHERE company_id=$1", [w.companyId]))[0].n
      ).toBe(0);
      const submitted = await submitPendingSack(w.companyId, draft.operationId, plan.version, actor, plan.fingerprint);
      expect(submitted).toMatchObject({
        status: "submitted",
        quantity: 200,
        voucherId: pending.voucherId,
        replayed: false,
      });
      if (!("reclassificationVoucherId" in submitted)) throw new Error("Submitted sack did not return a voucher");
      const result = readSubmittedSack(draft.operationId, submitted);
      expect(result.batches.map((r) => r.status)).toEqual(["receiving", "receiving"]);
      expect(result.batches.every((r) => r.locationId === w.locationId && r.sackId === draft.operationId)).toBe(true);
      const stock = await w.q(
        "SELECT sum(quantity)::text AS qty, sum(quantity*average_cost)::text AS value FROM retail_variant_inventory WHERE company_id=$1",
        [w.companyId]
      );
      expect(Number(stock[0].qty)).toBe(200);
      expect(Number(stock[0].value)).toBe(200);
      const entries = await w.q(
        "SELECT e.supplier_id,e.debit_amount,e.credit_amount,a.code FROM voucher_entries e LEFT JOIN ledger_accounts a ON a.id=e.ledger_account_id WHERE e.voucher_id=$1",
        [submitted.reclassificationVoucherId]
      );
      expect(entries).toHaveLength(2);
      expect(entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ supplier_id: null, code: "RETAIL-PENDING-SACK", credit_amount: "200.00" }),
          expect.objectContaining({ supplier_id: null, code: "RETAIL-INVENTORY", debit_amount: "200.00" }),
        ])
      );
      expect(
        (
          await w.q(
            "SELECT sum(e.credit_amount-e.debit_amount)::text AS total FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND e.supplier_id=$2 AND v.deleted_at IS NULL",
            [w.companyId, supplierId]
          )
        )[0].total
      ).toBe("200.00");
      expect(
        await submitPendingSack(w.companyId, draft.operationId, plan.version, actor, plan.fingerprint)
      ).toMatchObject({ replayed: true, reclassificationVoucherId: submitted.reclassificationVoucherId });
      expect(
        (
          await w.q("SELECT count(*)::int n FROM vouchers WHERE company_id=$1 AND voucher_number=$2", [
            w.companyId,
            `RETAIL-SACK-SUB-${draft.operationId}`,
          ])
        )[0].n
      ).toBe(1);
      expect(
        (
          await w.q(
            "SELECT count(*)::int n FROM retail_stock_movements WHERE company_id=$1 AND reference_type='pending_sack' AND reference_id=$2",
            [w.companyId, String(draft.operationId)]
          )
        )[0].n
      ).toBe(2);
      expect(await getSackIntake(w.companyId, draft.operationId)).toMatchObject({ status: "submitted" });
      await expect(
        changeSackContents(w.companyId, draft.operationId, w.userId, {
          kind: "remove",
          expectedVersion: plan.version + 1,
          requestId: w.tag + "-after-sub",
          rowNumber: 2,
        })
      ).rejects.toThrow();
    }));
});
