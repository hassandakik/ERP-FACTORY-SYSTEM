/** A payment another user changed meanwhile, and a PC working offline: the routes refuse and leave the voucher alone. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { registerVoucherDeleteRoutes } from "../server/routes/voucher-entries/delete";
import { registerCentralPaymentReceiptDeleteRoute } from "../server/routes/vouchers/centralPaymentReceiptDeleteRoute";
import { registerCentralPaymentReceiptLifecycleRoutes } from "../server/routes/vouchers/centralPaymentReceiptLifecycleRoute";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileChanging } from "./helpers/money99aRoute";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

afterEach(() => vi.unstubAllEnvs());

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
const alive = async (w: FactoryWorld, id: number) =>
  (await w.q("SELECT id FROM vouchers WHERE id = $1 AND deleted_at IS NULL", [id])).length === 1;

async function cashVoucher(w: FactoryWorld, over: Row = {}) {
  const cash = await ledgerOf(w, "TILL", "Cash");
  const cost = await ledgerOf(w, "COST", "Expense");
  const id = await voucherOf(
    w,
    [
      [cost, "50", "0"],
      [cash, "0", "50"],
    ],
    over
  );
  return { id, cash, cost };
}

describe("a payment changed by someone else at the same moment", () => {
  it("is not edited or deleted by the payment route any more", async () => {
    await erp(async (w) => {
      const { id, cash, cost } = await cashVoucher(w, { voucher_type: "Payment" });
      const edit = () =>
        routeAlone(w, registerCentralPaymentReceiptLifecycleRoutes)
          .patch(`/api/vouchers/${id}/payment-receipt`)
          .send({
            voucherType: "Payment",
            voucherDate: "2026-06-15",
            paymentAccountType: "ledger",
            paymentAccountId: cash,
            entries: [{ accountType: "ledger", accountId: cost, amount: "60.00" }],
          });
      const remove = () => routeAlone(w, registerCentralPaymentReceiptDeleteRoute).delete(`/api/vouchers/${id}`);
      const optional: [string, unknown[]] = ["UPDATE vouchers SET optional = true WHERE id = $1", [id]];
      const refused = await whileChanging(w, /FOR UPDATE/, optional, edit);
      expect(refused.body.message).toMatch(/changed during update/);
      await w.q("UPDATE vouchers SET optional = false WHERE id = $1", [id]);
      expect((await whileChanging(w, /FOR UPDATE/, optional, remove)).status).toBe(599);
      await w.q("UPDATE vouchers SET optional = false WHERE id = $1", [id]);
      const gone: [string, unknown[]] = ["UPDATE vouchers SET deleted_at = now() WHERE id = $1", [id]];
      expect((await whileChanging(w, /FOR UPDATE/, gone, edit)).body.message).toMatch(/not found/i);
      expect(await w.q("SELECT total_amount::float8 AS total FROM vouchers WHERE id = $1", [id])).toEqual([
        { total: 50 },
      ]);
    });
  });
});

describe("a PC working offline", () => {
  it("refuses changes it could not repeat in the cloud: a journal's delete and one leg of an intercompany transfer", async () => {
    await erp(async (w) => {
      const insert = rowInserter(w.one);
      const { id, cash, cost } = await cashVoucher(w, { voucher_type: "Payment" });
      await insert("inter_company_transfers", {
        from_company_id: w.companyId,
        to_company_id: w.companyId,
        from_ledger_account_id: cash,
        to_ledger_account_id: cost,
        from_voucher_id: id,
        amount: "50",
        transfer_date: "2026-06-15",
        transfer_type: "payment",
      });
      const journal = await voucherOf(w, [
        [cost, "1", "0"],
        [cash, "0", "1"],
      ]);
      vi.stubEnv("OFFLINE_PC_LOCAL_MODE", "entry");
      const removed = await routeAlone(w, registerVoucherDeleteRoutes).delete(`/api/vouchers/${journal}`);
      expect([removed.status, removed.body.code]).toEqual([423, "OFFLINE_PC_LOCAL_DELETE_NOT_SUPPORTED"]);
      const leg = await routeAlone(w, registerCentralPaymentReceiptDeleteRoute).delete(`/api/vouchers/${id}`);
      const edit = await routeAlone(w, registerCentralPaymentReceiptLifecycleRoutes)
        .patch(`/api/vouchers/${id}/payment-receipt`)
        .send({
          voucherType: "Payment",
          voucherDate: "2026-06-15",
          paymentAccountType: "ledger",
          paymentAccountId: cash,
          entries: [{ accountType: "ledger", accountId: cost, amount: "60.00" }],
        });
      for (const res of [leg, edit])
        expect([res.status, res.body.code]).toEqual([409, "EDGE_PAYMENT_INTERCOMPANY_ONLINE_ONLY"]);
      expect([await alive(w, id), await alive(w, journal)]).toEqual([true, true]);
    });
  });
});
