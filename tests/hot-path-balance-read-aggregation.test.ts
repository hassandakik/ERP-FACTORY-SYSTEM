/**
 * Hot-path balance reads aggregate voucher movements in PostgreSQL. Measured
 * with the statements each path issues against a rolled-back world: the
 * Accounts list, the voucher sidebar, the single cash-account currency summary
 * and the customer balances issue the same number of statements whether the
 * company has 2 or 32 vouchers, every statement that reads voucher_entries
 * aggregates (SUM/COUNT/GROUP BY) instead of returning lines, and the
 * figures are right.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { getCashLedgerAccountSummary } from "../server/services/accounting/cashLedgerAccountSummaryService";
import { getCustomersWithBalances } from "../server/services/customers/customerBalanceQuery";

afterEach(() => vi.restoreAllMocks());

describe("hot-path balance reads", () => {
  it("issue a fixed number of aggregating statements however many vouchers exist", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
      const cash = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Cash A', 'Cash') RETURNING id`,
        [w.companyId, `${w.tag}CA`]
      );
      // A second cash account the single-account summary must not read.
      const otherCash = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Cash B', 'Cash') RETURNING id`,
        [w.companyId, `${w.tag}CB`]
      );
      const customer = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Hot Path Buyer') RETURNING id`,
        [w.companyId, `${w.tag}CU`]
      );
      let vouchers = 0;
      const receive = async (account: number) => {
        vouchers += 1;
        const voucher = await w.one(
          `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount)
           VALUES ($1, 'Receipt', $2, '2026-03-01', 10) RETURNING id`,
          [w.companyId, `${w.tag}-V${vouchers}`]
        );
        await w.q(
          `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount)
           VALUES ($1, $2, $3, 10, 0)`,
          [w.companyId, voucher, account]
        );
        await w.q(
          `INSERT INTO voucher_entries (company_id, voucher_id, customer_id, debit_amount, credit_amount)
           VALUES ($1, $2, $3, 0, 10)`,
          [w.companyId, voucher, customer]
        );
      };

      // The voucher sidebar caches per company for 30 seconds; step past it.
      const realNow = Date.now.bind(Date);
      let skew = 0;
      vi.spyOn(Date, "now").mockImplementation(() => realNow() + skew);
      const ok = async (url: string) => {
        const res = await w.agent.get(url);
        expect(res.status, res.text).toBe(200);
        return res.body;
      };
      const paths = {
        accounts: () => ok("/api/accounts/all"),
        sidebar: () => ok("/api/accounts/voucher-sidebar"),
        cashSummary: () => getCashLedgerAccountSummary(w.companyId, cash),
        customers: () => getCustomersWithBalances(w.companyId),
      };
      const measure = async () => {
        skew += 60_000;
        const counts: Record<string, number> = {};
        for (const [name, run] of Object.entries(paths)) {
          const issued = await recordWorldQueries(w.client, run);
          const entryReads = issued.filter((sql) => /\bvoucher_entries\b/.test(sql) && /^(WITH|SELECT)\b/i.test(sql));
          expect(
            entryReads.filter((sql) => !/GROUP BY|\bSUM\(|\bCOUNT\(/i.test(sql)),
            `${name} reads voucher lines`
          ).toEqual([]);
          counts[name] = issued.length;
        }
        return counts;
      };

      await receive(cash);
      await receive(otherCash);
      const few = await measure();
      for (let i = 0; i < 30; i += 1) await receive(i % 2 ? cash : otherCash);
      expect(await measure()).toEqual(few);

      // 16 receipts of 10 into Cash A; the 16 into Cash B do not leak into it.
      const summary = await getCashLedgerAccountSummary(w.companyId, cash);
      expect(summary).toMatchObject({ id: cash, historicalBaseBalance: "160.000000" });
      const buyer = (await getCustomersWithBalances(w.companyId)).find((row) => row.id === customer);
      expect(Number(buyer?.balance)).toBe(320);
    }));
});
