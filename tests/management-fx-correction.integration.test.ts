/**
 * Historical foreign-currency correction under a management lock, on a real
 * PostgreSQL transaction that is rolled back afterwards.
 */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { ledger } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { postErpEntriesTx } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { correctClosedManagementLedgerTx } from "../server/services/accounting/closedManagementLedgerCorrection";
import { readVoucherEditVersion } from "../server/services/accounting/voucher/voucherEditVersion";
import { defined } from "@shared/defined";

async function lockManagement(w: FactoryWorld, through: string) {
  await w.q(
    `INSERT INTO erp_management_period_events(company_id,revision,locked_through,baseline,snapshot_hash,actor_id,reason)
     VALUES($1,1,$2,'{"netPosition":0,"forUs":{"total":0,"accounts":[]},"onUs":{"total":0,"accounts":[]}}',$3,$4,'test lock')`,
    [w.companyId, through, "b".repeat(64), w.userId]
  );
}
const zmw = (ledgerAccountId: number, side: "debit" | "credit", native: string, rate: string) => {
  const base = (Number(native) / Number(rate)).toFixed(6);
  return {
    ledgerAccountId,
    debitAmount: side === "debit" ? Number(base).toFixed(2) : "0",
    creditAmount: side === "credit" ? Number(base).toFixed(2) : "0",
    transactionCurrency: "ZMW",
    transactionDebitAmount: side === "debit" ? native : "0",
    transactionCreditAmount: side === "credit" ? native : "0",
    baseDebitAmount: side === "debit" ? base : "0",
    baseCreditAmount: side === "credit" ? base : "0",
    historicalExchangeRate: Number(rate).toFixed(10),
    rateConvention: "TRANSACTION_PER_BASE",
  };
};

describe("historical foreign-currency correction", () => {
  it("keeps the original currency, native amounts and historical rate; refuses today's rate", async () => {
    await withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='erp', base_currency='USD' WHERE id=$1", [w.companyId]);
      const cash = await ledger(w, "ZCASH", "Cash");
      const exp = await ledger(w, "ZEXP", "Expense");
      const actor = { userId: w.userId, username: w.username };
      const original = await db.transaction((tx) =>
        postErpEntriesTx(tx, {
          companyId: w.companyId,
          voucherType: "Journal",
          voucherDate: "2026-01-15",
          currency: "ZMW",
          exchangeRate: "25",
          description: "ZMW expense",
          entries: [zmw(exp, "debit", "2500", "25"), zmw(cash, "credit", "2500", "25")],
          source: { type: "manual-journal", id: "fx-" + w.tag },
          actor,
        })
      );
      await lockManagement(w, "2026-01-31");
      // Today's ZMW rate is very different: it must never be applied to history.
      await w.q(
        "INSERT INTO exchange_rates(company_id,from_currency,to_currency,rate,effective_date) VALUES($1,'USD','ZMW',20,CURRENT_DATE)",
        [w.companyId]
      );
      const before = await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [original.voucher.id]);
      const version = await readVoucherEditVersion(db, original.voucher.id, w.companyId);
      const correct = (native: string, rate: string) =>
        db.transaction((tx) =>
          correctClosedManagementLedgerTx(tx, {
            companyId: w.companyId,
            voucherId: original.voucher.id,
            role: "Admin",
            actor,
            versionCheck: { expectedVersion: version ?? undefined, route: "test" },
            proposed: {
              voucher: {
                companyId: w.companyId,
                voucherType: "Journal",
                voucherDate: "2026-01-15",
                currency: "ZMW",
                totalAmount: "0",
                description: "Corrected ZMW expense",
              },
              entries: [zmw(exp, "debit", native, rate), zmw(cash, "credit", native, rate)],
            },
          })
        );
      await expect(correct("3000", "20")).rejects.toMatchObject({ code: "MANAGEMENT_CORRECTION_REVIEW_REQUIRED" });
      const corrected = defined(await correct("3000", "25"), "corrected");
      expect(corrected?.closedPeriodCorrection).toBe(true);
      expect(await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [original.voucher.id])).toEqual(
        before
      );
      const rows = await w.q<{
        currency: string;
        date: string;
        account: number | null;
        native: string;
        base: string;
        rate: string;
      }>(
        `SELECT v.id, v.currency, v.voucher_date::text AS date, e.ledger_account_id AS account,
           e.transaction_debit_amount::numeric - e.transaction_credit_amount::numeric AS native,
           e.base_debit_amount::numeric - e.base_credit_amount::numeric AS base, e.historical_exchange_rate::numeric AS rate
         FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id WHERE v.id IN ($1,$2) ORDER BY v.id,e.id`,
        [corrected.reversalVoucherId, corrected.voucher.id]
      );
      expect(rows.every((r) => r.currency === "ZMW" && Number(r.rate) === 25 && r.date > "2026-01-31")).toBe(true);
      const expense = rows.filter((r) => r.account === exp);
      // Reversal -2500 ZMW / -100 USD, replacement +3000 ZMW / +120 USD at the original 25.
      expect(expense.map((r) => [Number(r.native), Number(r.base)])).toEqual([
        [-2500, -100],
        [3000, 120],
      ]);
      const fxRows = await w.q("SELECT count(*)::int AS n FROM accounting_fx_realizations WHERE company_id=$1", [
        w.companyId,
      ]);
      expect(fxRows).toEqual([{ n: 0 }]);
    });
  }, 60000);
});
