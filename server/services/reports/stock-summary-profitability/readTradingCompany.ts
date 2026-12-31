import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { resultRows } from "../../../lib/queryResult";
import type { CompanyPeriod } from "./readErpCompany";
import { compareAmounts, notApplicable } from "./reportChecks";
import type { CompanyReportData } from "./reportRow";

/**
 * Hassan Trading buys containers for the other companies and passes them on at
 * cost. It keeps no stock: a container belongs to the company that receives it,
 * where it is counted as inwards. Its sales, purchases and cost of sales are
 * each booked and taken back by an equal journal, so there is no trading
 * profit to report, and counting its sales would count the same goods twice.
 *
 * What was passed on is shown in the check: every amount booked on its trading
 * accounts against what was taken back. Any difference would be a real margin.
 */
export async function readTradingCompany(tx: DbTransaction, period: CompanyPeriod): Promise<CompanyReportData> {
  const [traded] = resultRows<{ accounts: number; debit: string; credit: string; differing: number }>(
    await tx.execute(sql`
      WITH accounts AS (
        SELECT DISTINCT a.id FROM intercompany_relationship_policies p
          CROSS JOIN LATERAL (VALUES (p.source_sales_account_id), (p.source_cost_account_id),
                                     (p.source_purchase_account_id)) AS a(id)
         WHERE p.source_company_id = ${period.companyId} AND a.id IS NOT NULL
      ), sums AS (
        SELECT e.ledger_account_id, SUM(e.debit_amount) AS debit, SUM(e.credit_amount) AS credit
          FROM voucher_entries e
          JOIN vouchers v ON v.id = e.voucher_id
         WHERE v.company_id = ${period.companyId} AND NOT v.optional AND v.deleted_at IS NULL
           AND COALESCE(v.effective_date, v.voucher_date) BETWEEN ${period.startDate}::date AND ${period.endDate}::date
           AND e.ledger_account_id IN (SELECT id FROM accounts)
         GROUP BY e.ledger_account_id
      )
      SELECT (SELECT COUNT(*) FROM accounts)::int AS accounts, COALESCE(SUM(debit), 0)::text AS debit,
             COALESCE(SUM(credit), 0)::text AS credit, (COUNT(*) FILTER (WHERE debit <> credit))::int AS differing
        FROM sums
    `)
  );
  const check = traded?.accounts
    ? compareAmounts("trading-ledger", toMoney(traded.credit), toMoney(traded.debit), traded.differing)
    : notApplicable("trading-ledger");
  return { source: "trading", opening: [], lines: [], checks: [check], warnings: [] };
}
