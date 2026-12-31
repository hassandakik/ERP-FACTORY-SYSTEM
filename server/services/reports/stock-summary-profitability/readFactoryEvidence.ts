import { sql } from "drizzle-orm";
import type { StockReportCheck } from "@shared/stockSummaryProfitability";
import type { DbTransaction } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";
import { resultRows } from "../../../lib/queryResult";
import type { PosBaleSale } from "./factoryBaleLines";
import type { FactoryScope } from "./readFactoryHistory";
import { compareVouchers, type VoucherEvidence } from "./readErpLedgerEvidence";
import type { ReportLine } from "./reportRow";

/** Bales sold over the factory's own counter, by the sale that recorded them. */
export async function readPosBaleSales(tx: DbTransaction, scope: FactoryScope): Promise<Map<number, PosBaleSale>> {
  const rows = resultRows<{ baleId: number; saleId: number; saleNumber: string; day: string; price: string | null }>(
    await tx.execute(sql`
      SELECT sb.bale_id AS "baleId", s.id AS "saleId", s.sale_number AS "saleNumber", s.tx_date::text AS day,
             (SELECT MAX(i.unit_price)::text FROM factory_pos_sale_items i
               WHERE i.sale_id = s.id AND i.product_id = b.product_id AND s.currency_code = 'USD') AS price
        FROM factory_pos_sale_bales sb
        JOIN factory_pos_sales s ON s.id = sb.sale_id AND s.company_id = sb.company_id
        JOIN factory_bales b ON b.id = sb.bale_id AND b.company_id = sb.company_id
       WHERE sb.company_id = ${scope.companyId}
         AND s.tx_date BETWEEN ${scope.startDate}::date AND ${scope.endDate}::date
    `)
  );
  return new Map(
    rows.map(({ baleId, price, ...sale }) => [baleId, { ...sale, price: price === null ? null : toMoney(price) }])
  );
}

/** What each order charges for all of its bales, now: the figure its invoice journal is posted from. */
async function readOrderTotals(tx: DbTransaction, scope: FactoryScope, orderIds: readonly number[]) {
  const rows = resultRows<{ orderId: number; amount: string }>(
    await tx.execute(sql`
      SELECT l.order_id AS "orderId", SUM(l.price_used)::text AS amount
        FROM customer_order_bales l JOIN customer_orders o ON o.id = l.order_id AND o.company_id = ${scope.companyId}
       WHERE l.order_id IN (SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify(orderIds)}::jsonb))
       GROUP BY l.order_id
    `)
  );
  return new Map(rows.map((row) => [row.orderId, row.amount]));
}

type SalesVoucher = { voucherId: number; orderId: number | null; amount: string; inPeriod: boolean };

/** Bale sales income by the order that a voucher was posted for: INV-GL-<company>-<order> or FDINV-<company>-<order>. */
async function readSalesIncome(tx: DbTransaction, scope: FactoryScope, orderIds: readonly number[]) {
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

/**
 * Each invoiced order against the income posted for it. A bale added later to
 * an old invoice is a sale of this period while its journal covers the whole
 * order, so the order's difference is what is carried over. Income posted in the
 * period for anything the bales do not show is a sale the report has missed.
 */
export async function readFactoryLedger(
  tx: DbTransaction,
  scope: FactoryScope,
  lines: readonly ReportLine[],
  isOtherInvoice: (orderId: number) => boolean
): Promise<{ check: StockReportCheck; voucherByOrder: Map<number, number> }> {
  const sold = new Map<number, ReportLine[]>();
  const counterSales: ReportLine[] = [];
  for (const line of lines) {
    if (line.category !== "sale") continue;
    if (line.document) sold.set(line.document.id, [...(sold.get(line.document.id) ?? []), line]);
    else counterSales.push(line);
  }
  const income = await readSalesIncome(tx, scope, [...sold.keys()]);
  const orderTotals = await readOrderTotals(tx, scope, [...sold.keys()]);
  const total = (sales: readonly ReportLine[]) => sumMoney(sales.map((line) => line.sales?.grossSales)).toFixed();
  const evidence: VoucherEvidence[] = [...sold].map(([orderId, sales]) => {
    const posted = income.filter((row) => row.orderId === orderId);
    const document = total(sales);
    const difference = sumMoney(posted.map((row) => row.amount)).minus(toMoney(orderTotals.get(orderId)));
    return {
      voucherId: posted[0]?.voucherId ?? 0,
      document,
      ledger: toMoney(document).plus(difference).toFixed(),
      lines: 0,
    };
  });
  const others = income.filter(
    (row) => row.inPeriod && (row.orderId === null || (!sold.has(row.orderId) && !isOtherInvoice(row.orderId)))
  );
  const ledger = sumMoney(others.map((row) => row.amount)).toFixed();
  if (others.length || counterSales.length) {
    evidence.push({ voucherId: 0, document: total(counterSales), ledger, lines: counterSales.length });
  }
  return {
    check: compareVouchers("sales-ledger", evidence),
    voucherByOrder: new Map(income.flatMap((row) => (row.orderId === null ? [] : [[row.orderId, row.voucherId]]))),
  };
}
