import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { saveSackIntakeDraft, getSackIntake } from "../server/services/retail/retailSackIntakeDraft";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";
import { reverseExternalPendingSack } from "../server/services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import { readPendingSackControl } from "../server/services/retail/readPendingSackControl";

async function fixture(w: FactoryWorld, cost = "200") {
  await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
  const supplierId = await w.one(
    "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",
    [w.companyId, w.tag + "SUP"]
  );
  const actor = { userId: w.userId, username: w.username };
  const date = await db.transaction((tx) => companyBusinessDate(w.companyId, tx));
  const draft = await saveSackIntakeDraft(w.companyId, w.userId, {
    sourceType: "external",
    idempotencyKey: w.tag + "-accounting",
    supplierId,
    locationId: w.locationId,
    sackReference: w.tag + "-B",
    invoiceReference: w.tag + "-INV",
    invoiceDate: date,
    currency: "USD",
    exchangeRate: "1",
    totalCost: cost,
  });
  const pending = await confirmSackIntake(w.companyId, draft.operationId, actor, {
    expectedVersion: 0,
    confirmNewPayable: true,
  });
  const id = draft.operationId,
    // A replayed confirmation answers only { operationId, replayed }.
    version = Number("version" in pending ? pending.version : undefined),
    pendingVoucherId = "voucherId" in pending ? pending.voucherId : undefined;
  const input = {
    expectedVersion: version,
    reason: "Supplier accepted return of unopened sack",
    confirmSupplierCredit: true,
  };
  const reverse = (raw: unknown = input) => reverseExternalPendingSack(w.companyId, id, raw, actor);
  const balance = async () =>
    Number(
      (
        await w.q(
          "SELECT COALESCE(sum(e.credit_amount-e.debit_amount),0)::text AS total FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND e.supplier_id=$2 AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,false)",
          [w.companyId, supplierId]
        )
      )[0].total
    );
  const stock = async () =>
    Number((await w.q("SELECT count(*) AS n FROM retail_variant_inventory WHERE company_id=$1", [w.companyId]))[0].n);
  return { id, version, input, reverse, balance, stock, supplierId, pending, pendingVoucherId };
}
describe("Phase 8 pending accounting reversal", () => {
  it("preserves original evidence, reverses an unopened asset and supplier credit once, and creates no stock", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w);
      expect(await f.balance()).toBe(200);
      expect(await readPendingSackControl(db, w.companyId)).toMatchObject({
        pendingSacks: 1,
        expected: "200.00",
        ledger: "200.00",
        difference: "0.00",
        reconciled: true,
      });
      await expect(f.reverse({ ...f.input, expectedVersion: f.version + 1 })).rejects.toThrow(/changed/);
      await expect(f.reverse({ ...f.input, confirmSupplierCredit: false })).rejects.toThrow();
      const result = await f.reverse();
      expect(result).toMatchObject({
        status: "reversed",
        accountingStatus: "reversed",
        replayed: false,
        version: f.version + 1,
      });
      const voucherId = Number("reversalVoucherId" in result ? result.reversalVoucherId : undefined);
      expect(voucherId).toBeGreaterThan(0);
      const [voucher] = await w.q(
        "SELECT reversal_of_voucher_id,deleted_at,voucher_number FROM vouchers WHERE company_id=$1 AND id=$2",
        [w.companyId, voucherId]
      );
      expect(voucher.reversal_of_voucher_id).toBe(f.pendingVoucherId);
      expect(voucher.deleted_at).toBeNull();
      expect(voucher.voucher_number).toBe("RETAIL-SACK-REV-" + f.id);
      expect(await f.balance()).toBe(0);
      expect(await f.stock()).toBe(0);
      expect(await readPendingSackControl(db, w.companyId)).toMatchObject({
        pendingSacks: 0,
        expected: "0.00",
        ledger: "0.00",
        difference: "0.00",
        reconciled: true,
      });
      expect(await f.reverse()).toMatchObject({ replayed: true, reversalVoucherId: voucherId });
      expect(await getSackIntake(w.companyId, f.id)).toMatchObject({
        status: "reversed",
        voucherId: f.pendingVoucherId,
        reversalVoucherId: voucherId,
      });
      expect(
        Number(
          (
            await w.q("SELECT count(*) n FROM vouchers WHERE company_id=$1 AND voucher_number=$2", [
              w.companyId,
              "RETAIL-SACK-REV-" + f.id,
            ])
          )[0].n
        )
      ).toBe(1);
    }));
  it("refuses ambiguous opening balances and preserves the original credit", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w);
      await w.q("UPDATE suppliers SET opening_balance=10 WHERE company_id=$1 AND id=$2", [w.companyId, f.supplierId]);
      await expect(f.reverse()).rejects.toThrow(/opening balance/);
      expect(await f.balance()).toBe(200);
      expect(await getSackIntake(w.companyId, f.id)).toMatchObject({ status: "pending", version: f.version });
      expect(await f.stock()).toBe(0);
    }));
  it("zero-cost pending sack reversal retains history without a voucher", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w, "0");
      expect(await f.reverse()).toMatchObject({ status: "reversed", reversalVoucherId: null });
      expect(await f.balance()).toBe(0);
      expect(await f.stock()).toBe(0);
      expect(await readPendingSackControl(db, w.companyId)).toMatchObject({ pendingSacks: 0, reconciled: true });
    }));
});
