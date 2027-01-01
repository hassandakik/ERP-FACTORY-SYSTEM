/**
 * What the ledger booked for sales, next to the documents it was booked from.
 *
 * These are cross-checks, not balances: each query adds up the lines of single
 * vouchers again on purpose, so that a report on sale documents can be compared
 * with the books. No figure of a report comes from here; a balance comes from
 * the engine in ../balances.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";

/** One company and the days that are compared. */
export interface EvidencePeriod {
  companyId: number;
  startDate: string;
  endDate: string;
}

export interface LedgerScope extends EvidencePeriod {
  companyType: string | null;
  locationIds: number[];
  /** Every location of the company: only then can a journal without a location be told apart. */
  wholeCompany: boolean;
}

export type VoucherEvidence = { voucherId: number; document: string; ledger: string; lines: number };

const postedInPeriod = (scope: LedgerScope) => sql`
  NOT v.optional AND v.deleted_at IS NULL
  AND COALESCE(v.effective_date,v.voucher_date) BETWEEN ${scope.startDate}::date AND ${scope.endDate}::date`;

/**
 * Per voucher: the sale lines against what the voucher booked. An own sale
 * credits an income account. A supplier-partner sale credits what is owed to
 * the supplier, so its credit side as a whole is compared.
 */
export async function readSaleVouchers(tx: DbTransaction, scope: LedgerScope): Promise<VoucherEvidence[]> {
  const booked =
    scope.companyType === "supplier_partner"
      ? sql`SELECT CASE WHEN s.amount<0 THEN -SUM(e.debit_amount) ELSE SUM(e.credit_amount) END
              FROM voucher_entries e WHERE e.voucher_id=v.id`
      : sql`SELECT SUM(e.credit_amount-e.debit_amount) FROM voucher_entries e
              JOIN ledger_accounts a ON a.id=e.ledger_account_id AND a.company_id=${scope.companyId}
             WHERE e.voucher_id=v.id AND a.account_type ILIKE '%income%'`;
  const result = await tx.execute<VoucherEvidence>(sql`
    SELECT v.id AS "voucherId", COALESCE(s.amount,0)::text AS document, COALESCE((${booked}),0)::text AS ledger,
           COALESCE(s.lines,0)::int AS lines
      FROM vouchers v
      LEFT JOIN LATERAL (SELECT SUM(i.total_sales) AS amount, COUNT(*) AS lines FROM sales_items i WHERE i.voucher_id=v.id) s ON TRUE
     WHERE v.company_id=${scope.companyId} AND ${postedInPeriod(scope)} AND v.voucher_type='Sales'
       AND (v.location_id IN ${scope.locationIds} ${scope.wholeCompany ? sql`OR v.location_id IS NULL` : sql``})
  `);
  return result.rows;
}

/** Revenue booked on the sales accounts by other vouchers: sales the stock documents know nothing about. */
export async function readOtherRevenue(tx: DbTransaction, scope: LedgerScope): Promise<VoucherEvidence[]> {
  if (!scope.wholeCompany || scope.companyType === "supplier_partner") return [];
  const result = await tx.execute<VoucherEvidence>(sql`
    WITH sales_accounts AS (
      SELECT DISTINCT e.ledger_account_id AS id FROM voucher_entries e
        JOIN vouchers v ON v.id=e.voucher_id
        JOIN ledger_accounts a ON a.id=e.ledger_account_id AND a.company_id=${scope.companyId}
       WHERE v.company_id=${scope.companyId} AND ${postedInPeriod(scope)} AND v.voucher_type='Sales' AND a.account_type ILIKE '%income%'
         AND EXISTS (SELECT 1 FROM sales_items i WHERE i.voucher_id=v.id)
    )
    SELECT v.id AS "voucherId", '0' AS document, SUM(e.credit_amount-e.debit_amount)::text AS ledger, 0 AS lines
      FROM voucher_entries e JOIN sales_accounts s ON s.id=e.ledger_account_id
      JOIN vouchers v ON v.id=e.voucher_id
     WHERE v.company_id=${scope.companyId} AND ${postedInPeriod(scope)} AND v.voucher_type NOT IN ('Sales','Credit Note','Debit Note')
     GROUP BY v.id HAVING SUM(e.credit_amount-e.debit_amount)<>0
  `);
  return result.rows;
}

/**
 * A credit note books only the refund less the cost that returned to stock.
 * Comparing the ledger with the whole refund would always look wrong.
 */
export async function readReturnVouchers(tx: DbTransaction, scope: LedgerScope): Promise<VoucherEvidence[]> {
  const result = await tx.execute<VoucherEvidence>(sql`
    SELECT v.id AS "voucherId", n.margin::text AS document,
           COALESCE((SELECT SUM(e.debit_amount-e.credit_amount) FROM voucher_entries e
              JOIN ledger_accounts a ON a.id=e.ledger_account_id AND a.company_id=${scope.companyId}
             WHERE e.voucher_id=v.id AND (a.account_type ILIKE '%income%' OR a.account_type ILIKE '%expense%')),0)::text
             AS ledger, n.lines::int AS lines
      FROM vouchers v
      JOIN LATERAL (SELECT SUM(i.total_value-COALESCE(i.value_moved,i.quantity*i.inventory_cost,0)) AS margin, COUNT(*) AS lines
                      FROM credit_note_items i WHERE i.voucher_id=v.id AND i.location_id IN ${scope.locationIds}) n
        ON n.margin IS NOT NULL
     WHERE v.company_id=${scope.companyId} AND ${postedInPeriod(scope)} AND v.voucher_type='Credit Note'
  `);
  return result.rows;
}

export type SalesVoucher = { voucherId: number; orderId: number | null; amount: string; inPeriod: boolean };

/** Bale sales income by the order that a voucher was posted for: INV-GL-<company>-<order> or FDINV-<company>-<order>. */
export async function readFactorySalesIncome(tx: DbTransaction, scope: EvidencePeriod, orderIds: readonly number[]) {
  return resultRows<SalesVoucher>(
    await tx.execute(sql`
      WITH income AS (
        SELECT v.id AS "voucherId", COALESCE(v.effective_date, v.voucher_date) AS day,
               SUBSTRING(v.voucher_number FROM ${`^(?:INV-GL|FDINV)-${scope.companyId}-(\\d+)`})::int AS "orderId",
               SUM(e.credit_amount - e.debit_amount) AS amount
          FROM vouchers v
          JOIN voucher_entries e ON e.voucher_id = v.id
          JOIN ledger_accounts a ON a.id = e.ledger_account_id AND a.company_id = ${scope.companyId}
         WHERE v.company_id = ${scope.companyId} AND NOT v.optional AND v.deleted_at IS NULL
           AND a.code = 'FACTORY_BALE_SALES_INCOME'
         GROUP BY v.id
      )
      SELECT "voucherId", "orderId", amount::text,
             day BETWEEN ${scope.startDate}::date AND ${scope.endDate}::date AS "inPeriod"
        FROM income
       WHERE day BETWEEN ${scope.startDate}::date AND ${scope.endDate}::date
          OR "orderId" IN (SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify(orderIds)}::jsonb))
    `)
  );
}

/** Each completed retail sale of the period against the income its voucher booked. */
export async function readRetailSaleVouchers(
  tx: DbTransaction,
  scope: EvidencePeriod & { locationIds: number[]; timeZone: string }
) {
  return resultRows<VoucherEvidence & Record<string, unknown>>(
    await tx.execute(sql`
      SELECT COALESCE(s.accounting_voucher_id, 0) AS "voucherId", COUNT(i.id)::int AS lines,
             COALESCE(SUM(ROUND(i.quantity * i.unit_price, 2)), 0)::text AS document,
             COALESCE((SELECT SUM(e.credit_amount - e.debit_amount) FROM voucher_entries e
                         JOIN vouchers v ON v.id = e.voucher_id AND v.deleted_at IS NULL AND NOT v.optional
                         JOIN ledger_accounts a ON a.id = e.ledger_account_id AND a.company_id = ${scope.companyId}
                        WHERE v.id = s.accounting_voucher_id AND a.account_type ILIKE '%income%'), 0)::text AS ledger
        FROM retail_pos_sales s LEFT JOIN retail_pos_sale_items i ON i.sale_id = s.id AND i.company_id = s.company_id
       WHERE s.company_id = ${scope.companyId} AND s.status = 'completed' AND s.location_id IN ${scope.locationIds}
         AND ((s.created_at AT TIME ZONE 'UTC') AT TIME ZONE ${scope.timeZone})::date BETWEEN ${scope.startDate}::date AND ${scope.endDate}::date
       GROUP BY s.id
    `)
  );
}

/** Everything booked on the accounts of the trading company in the period, and what was taken back. */
export async function readTradingTurnover(tx: DbTransaction, period: EvidencePeriod) {
  const [turnover] = resultRows<{ accounts: number; debit: string; credit: string; differing: number }>(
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
  return turnover;
}
