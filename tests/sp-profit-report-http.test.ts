/**
 * GET /api/sp/report/profit over HTTP: a developer-approved net profit for a
 * whole calendar month is shown inside Gross Profit (Shared Charges unchanged,
 * Net = Gross - Shared), never as a separate Other Income / Expense figure; a
 * partial range keeps the source revenue-less-COGS arithmetic.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("Supplier Partner profit report", () => {
  it("folds an approved month correction into Gross Profit and keeps Shared Charges", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1`, [w.companyId]);
      const setup = await w.agent.post("/api/sp/setup").send({
        confirmation: "CHANGE SP SETUP",
        reason: "SP profit report world",
        idempotencyKey: `setup-${w.tag}`,
      });
      expect(setup.status, setup.text).toBe(200);
      const [shared] = await w.q(
        `SELECT id FROM ledger_accounts WHERE company_id = $1 AND sub_type = 'sp_shared_charges'`,
        [w.companyId]
      );
      const cash = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, active)
         VALUES ($1, $2::varchar, $2::text, 'Cash', '0', TRUE) RETURNING id`,
        [w.companyId, `${w.tag}CASH`]
      );
      const voucher = await w.one(
        `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, currency, optional)
         VALUES ($1, 'Journal', $2, '2026-09-10', '12.37', 'USD', false) RETURNING id`,
        [w.companyId, `${w.tag}-SC`]
      );
      await w.q(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
         VALUES ($1, $2, '12.37', '0'), ($1, $3, '0', '12.37')`,
        [voucher, shared.id, cash]
      );
      await w.q(
        `INSERT INTO sp_profit_manual_corrections
           (company_id, period_month, target_net_profit, original_net_profit, reason, actor_id, actor_name)
         VALUES ($1, '2026-09', '30.01', '-12.37', 'Approved September result', $2, 'dev')`,
        [w.companyId, w.userId]
      );

      const month = await w.agent.get("/api/sp/report/profit?startDate=2026-09-01&endDate=2026-09-30");
      expect(month.status, month.text).toBe(200);
      expect(month.body).toMatchObject({ totalSharedCharges: 12.37, grossProfit: 42.38, netProfit: 30.01 });
      expect(Object.keys(month.body).some((key) => /other/i.test(key))).toBe(false);

      // A partial range is not a closed month: no approved target applies.
      const partial = await w.agent.get("/api/sp/report/profit?startDate=2026-09-02&endDate=2026-09-30");
      expect(partial.body).toMatchObject({ totalSharedCharges: 12.37, grossProfit: 0, netProfit: -12.37 });
    }));
});
