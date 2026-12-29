import { describe, expect, it, vi } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { saveSackIntakeDraft, getSackIntake, listSackIntakes } from "../server/services/retail/retailSackIntakeDraft";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";
import { reverseExternalPendingSack } from "../server/services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import { postPaymentReceiptVoucherTx } from "../server/services/accounting/payment-receipt-voucher-posting/paymentReceiptVoucherPosting";
import { readPendingSackControl } from "../server/services/retail/readPendingSackControl";

async function fixture(w: FactoryWorld, cost = "200", existingSupplier?: number, suffix = "B") {
  await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
  const supplierId =
    existingSupplier ??
    (await w.one(
      "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",
      [w.companyId, w.tag + "SUP"]
    ));
  const actor = { userId: w.userId, username: w.username };
  const date = await db.transaction((tx) => companyBusinessDate(w.companyId, tx));
  const draft = await saveSackIntakeDraft(w.companyId, w.userId, {
    sourceType: "external",
    idempotencyKey: w.tag + "-accounting-" + suffix,
    supplierId,
    locationId: w.locationId,
    sackReference: w.tag + "-" + suffix,
    invoiceReference: w.tag + "-INV-" + suffix,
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

describe("multiple unopened external sacks for one supplier", () => {
  it("reverses two selected sacks while preserving another pending receipt and exact supplier credit", () =>
    withFactoryWorld(async (w) => {
      const first = await fixture(w, "96");
      const second = await fixture(w, "96", first.supplierId, "C");
      const retained = await fixture(w, "96", first.supplierId, "D");
      expect(await first.balance()).toBe(288);
      await expect(first.reverse()).resolves.toMatchObject({ status: "reversed", replayed: false });
      await expect(second.reverse()).resolves.toMatchObject({ status: "reversed", replayed: false });
      expect(await first.balance()).toBe(96);
      expect(await getSackIntake(w.companyId, retained.id)).toMatchObject({ status: "pending" });
      expect(await listSackIntakes(w.companyId, { status: "pending", limit: 1 })).toMatchObject({
        rows: [{ operationId: retained.id, status: "pending" }],
        nextOffset: null,
      });
      expect(await readPendingSackControl(db, w.companyId)).toMatchObject({
        pendingSacks: 1,
        expected: "96.00",
        ledger: "96.00",
        difference: "0.00",
        reconciled: true,
      });
      expect(await first.stock()).toBe(0);
      await expect(second.reverse()).resolves.toMatchObject({ replayed: true });
      expect(await first.balance()).toBe(96);
    }));

  it("still refuses a real supplier payment after an earlier sack reversal", () =>
    withFactoryWorld(async (w) => {
      const first = await fixture(w, "96");
      const second = await fixture(w, "96", first.supplierId, "C");
      await first.reverse();
      const cash = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type,active) VALUES($1,$2,'Cash','Cash',true) RETURNING id",
        [w.companyId, w.tag + "CASH"]
      );
      await db.transaction(async (tx) =>
        postPaymentReceiptVoucherTx(tx, {
          companyId: w.companyId,
          voucherType: "Payment",
          voucherDate: await companyBusinessDate(w.companyId, tx),
          paymentAccountType: "ledger",
          paymentAccountId: cash,
          entries: [{ accountType: "supplier", accountId: first.supplierId, amount: "10" }],
          notes: "Real supplier payment",
          optional: false,
          currency: "USD",
          exchangeRate: null,
          effectiveDate: null,
          sourceId: w.tag + "-payment",
          actor: { userId: w.userId, username: w.username },
          reason: "Test genuine settlement",
        })
      );
      await expect(second.reverse()).rejects.toThrow(/Supplier settlement requires reconciliation/);
      expect(await first.balance()).toBe(86);
      expect(await getSackIntake(w.companyId, second.id)).toMatchObject({ status: "pending" });
      expect(await readPendingSackControl(db, w.companyId)).toMatchObject({
        pendingSacks: 1,
        expected: "96.00",
        reconciled: true,
      });
    }));
});

describe("restore an unopened external receipt", () => {
  it("restores the same pending receipt and original credit, with no new cash or stock, and supports reversal again", () =>
    withFactoryWorld(async (w) => {
      vi.stubEnv("RETAIL_SACK_REVERSAL_ENABLED", "true");
      try {
        const first = await fixture(w, "96");
        const second = await fixture(w, "96", first.supplierId, "C");
        const reversed = await first.reverse();
        const version = first.version + 1;
        const reversalId = Number("reversalVoucherId" in reversed ? reversed.reversalVoucherId : undefined);
        const payload = {
          action: "restore",
          expectedVersion: version,
          reason: "Return original unopened sack to supplier receipt",
          confirmSupplierCredit: true,
        };
        const url = `/api/retail/sack-intake/${first.id}/reverse`;
        expect((await w.agent.post(url).send(payload)).status).toBe(403);
        const owner = await w.agentFor("Owner");
        expect((await owner.get("/api/retail/sack-intake").query({ status: "reversed" })).body.rows).toEqual([
          expect.objectContaining({ operationId: first.id }),
        ]);
        const restored = await owner.post(url).send(payload);
        expect(restored.status, restored.text).toBe(201);
        expect(restored.body).toMatchObject({
          operationId: first.id,
          status: "pending",
          voucherId: first.pendingVoucherId,
          version: version + 1,
        });
        expect(await first.balance()).toBe(192);
        expect(await first.stock()).toBe(0);
        expect(await getSackIntake(w.companyId, second.id)).toMatchObject({ status: "pending" });
        expect(await readPendingSackControl(db, w.companyId)).toMatchObject({
          pendingSacks: 2,
          expected: "192.00",
          ledger: "192.00",
          reconciled: true,
        });
        expect((await w.q("SELECT deleted_at FROM vouchers WHERE id=$1", [reversalId]))[0].deleted_at).not.toBeNull();
        expect((await owner.post(url).send(payload)).status).toBe(200);
        expect(await first.balance()).toBe(192);
        await expect(first.reverse({ ...first.input, expectedVersion: version + 1 })).resolves.toMatchObject({
          status: "reversed",
        });
        expect(await first.balance()).toBe(96);
      } finally {
        vi.unstubAllEnvs();
      }
    }));
});
