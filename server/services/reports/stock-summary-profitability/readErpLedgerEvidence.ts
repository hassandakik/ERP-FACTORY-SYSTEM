import { sql } from "drizzle-orm";
import type { StockReportCheck } from "@shared/stockSummaryProfitability";
import type { DbTransaction } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";
import { compareRounded, notApplicable } from "./reportChecks";

export interface LedgerScope {
  companyId: number;
  companyType: string | null;
  startDate: string;
  endDate: string;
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
async function readOtherRevenue(tx: DbTransaction, scope: LedgerScope): Promise<VoucherEvidence[]> {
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
async function readReturnVouchers(tx: DbTransaction, scope: LedgerScope): Promise<VoucherEvidence[]> {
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

/**
 * A sale in another currency is converted line by line on the document and once
 * for the voucher in the ledger, so each line may leave half a cent. The
 * difference is shown; a voucher counts only when rounding cannot explain it.
 */
export function compareVouchers(key: "sales-ledger" | "returns-ledger", rows: readonly VoucherEvidence[]) {
  const beyondRounding = rows.filter((row) =>
    toMoney(row.document)
      .minus(toMoney(row.ledger))
      .abs()
      .gt(toMoney("0.005").times(row.lines + 1))
  ).length;
  return compareRounded(
    key,
    sumMoney(rows.map((row) => row.document)),
    sumMoney(rows.map((row) => row.ledger)),
    beyondRounding
  );
}

export async function readErpLedgerChecks(tx: DbTransaction, scope: LedgerScope): Promise<StockReportCheck[]> {
  const sales = [...(await readSaleVouchers(tx, scope)), ...(await readOtherRevenue(tx, scope))];
  const returns = await readReturnVouchers(tx, scope);
  return [
    compareVouchers("sales-ledger", sales),
    returns.length ? compareVouchers("returns-ledger", returns) : notApplicable("returns-ledger"),
  ];
}
