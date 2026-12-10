import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { HttpError } from "../../../lib/httpError";
import { classifyRefSacSaleEvidence, summarizeRefSacSales, type RefSacReportFilters, type RefSacSaleRow, type RefSacSaleEvidence } from "@shared/factoryRefSacReports";

const MAX_SALES = 5000;
/** This compares full sale-level evidence exactly once, even for mixed sales
 * or product-filtered REF SAC lines. Revenue attributed to REF SACs is the
 * sum of just the selected immutable sale snapshots, never the whole voucher. */
export async function loadRefSacSales(executor: DatabaseOrTransaction, companyId: number, filters: RefSacReportFilters, priceVisible: boolean) {
  if (filters.container) return { sales: [], salesSummary: summarizeRefSacSales([],priceVisible), salesExcludedByContainer: true };
  const rows = resultRows<RefSacSaleEvidence & Record<string, unknown>>(await executor.execute(sql`
    WITH selected AS (
      SELECT ps.id AS sale_id, count(*)::int AS sack_count,
             sum(pi.ref_sac_weight_kg)::numeric(30,3)::text AS kg,
             sum(pi.total_amount)::numeric(32,2)::text AS ref_revenue
      FROM factory_pos_sales ps
      JOIN factory_pos_sale_items pi ON pi.company_id=ps.company_id AND pi.sale_id=ps.id
      LEFT JOIN factory_bale_products p ON p.company_id=pi.company_id AND p.id=pi.product_id
      WHERE ps.company_id=${companyId} AND pi.ref_sac_reference IS NOT NULL
        ${filters.locationId === undefined ? sql`` : sql`AND ps.location_id=${filters.locationId}`}
        ${filters.categoryId === undefined ? sql`` : sql`AND COALESCE(p.category_id,0)=${filters.categoryId}`}
        ${filters.customerId === undefined ? sql`` : sql`AND ps.customer_id=${filters.customerId}`}
        ${!filters.from ? sql`` : sql`AND ps.tx_date>=${filters.from}::date`}
        ${!filters.to ? sql`` : sql`AND ps.tx_date<=${filters.to}::date`}
        ${!filters.search ? sql`` : sql`AND position(lower(${filters.search}) in lower(concat_ws(' ',pi.product_name,pi.article_code,pi.ref_sac_reference)))>0`}
      GROUP BY ps.id
      ORDER BY ps.id DESC LIMIT ${MAX_SALES+1}
    )
    SELECT ps.id AS "saleId", ps.sale_number AS "saleNumber", ps.tx_date::text AS date,
      COALESCE(l.name,'Unassigned') AS "locationName", COALESCE(ps.customer_name,'Cash / unnamed') AS "customerName",
      ps.payment_type AS "paymentType", ps.status, t.sack_count AS "sackCount", t.kg,
      t.ref_revenue AS "refSacRevenueUsd", ps.total_amount::text AS "wholeSaleUsd",
      COALESCE(lines.amount,0)::numeric(32,2)::text AS "wholeLineTotalUsd",
      COALESCE(day.amount,0)::numeric(32,2)::text AS "daybookUsd",
      COALESCE(receipt.revenue,0)::numeric(32,2)::text AS "voucherRevenueUsd",
      receipt.number AS "receiptNumber", day.n::int AS "daybookCount", receipt.n::int AS "voucherCount",
      COALESCE(receipt.balanced,false) AS "voucherBalanced", receipt.currency AS "receiptCurrency",
      ps.currency_code AS "saleCurrency",
      (CASE WHEN ps.status='VOIDED' THEN cb.n=0 AND day.all_n=0 WHEN ps.payment_type='CREDIT' AND ps.customer_id IS NOT NULL THEN
        cb.sale_n=1 AND cb.sale_amount=ps.total_amount AND cb.deposit_n=CASE WHEN COALESCE(ps.deposit_amount,0)>0 THEN 1 ELSE 0 END
        AND cb.deposit_amount=COALESCE(ps.deposit_amount,0) AND cb.valid
        ELSE cb.n=0 END) AS "customerBalancesMatch",
      (ps.has_ref_sacs AND lines.amount=ps.total_amount AND lines.valid) AS "lineMatches",
      (CASE WHEN ps.status='COMPLETED' THEN lines.refs=links.n AND lines.links_match
            WHEN ps.status='VOIDED' THEN links.n=0 ELSE false END) AS "stockMatches"
    FROM selected t
    JOIN factory_pos_sales ps ON ps.company_id=${companyId} AND ps.id=t.sale_id
    LEFT JOIN locations l ON l.company_id=ps.company_id AND l.id=ps.location_id
    CROSS JOIN LATERAL (
      SELECT sum(pi.total_amount) AS amount,
        count(*) FILTER (WHERE pi.ref_sac_reference IS NOT NULL) AS refs,
        COALESCE(bool_and(pi.currency_code=ps.currency_code AND pi.total_amount=pi.unit_price*pi.quantity),false) AS valid,
        COALESCE(bool_and(CASE WHEN pi.ref_sac_reference IS NULL THEN true ELSE EXISTS (
          SELECT 1 FROM factory_ref_sacs s JOIN factory_master_bales m
            ON m.company_id=s.company_id AND m.id=s.master_bale_id
          WHERE s.company_id=pi.company_id AND s.reference_number=pi.ref_sac_reference
            AND s.sold_sale_id=ps.id AND s.voided_at IS NULL AND s.weight_kg=pi.ref_sac_weight_kg
            AND s.selling_price=pi.unit_price AND s.currency_code=pi.currency_code
            AND m.product_id=pi.product_id AND m.location_id=ps.location_id
        ) END),false) AS links_match
      FROM factory_pos_sale_items pi WHERE pi.company_id=ps.company_id AND pi.sale_id=ps.id
    ) lines
    CROSS JOIN LATERAL (
      SELECT count(*) AS n FROM factory_ref_sacs s WHERE s.company_id=ps.company_id AND s.sold_sale_id=ps.id
    ) links
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE d.tx_type='BALE_SALE') AS n,
        sum(d.amount_usd) FILTER (WHERE d.tx_type='BALE_SALE') AS amount, count(*) AS all_n
      FROM factory_daybook_entries d WHERE d.company_id=ps.company_id AND d.reference_table='factory_pos_sales'
        AND d.reference_id=ps.id
    ) day
    CROSS JOIN LATERAL (
      SELECT count(*) AS n,
        count(*) FILTER (WHERE cb.reference_type='FACTORY_POS_SALE') AS sale_n,
        COALESCE(sum(COALESCE(cb.debit_amount,0)-COALESCE(cb.credit_amount,0)) FILTER (WHERE cb.reference_type='FACTORY_POS_SALE'),0) AS sale_amount,
        count(*) FILTER (WHERE cb.reference_type='FACTORY_POS_DEPOSIT') AS deposit_n,
        COALESCE(sum(COALESCE(cb.credit_amount,0)-COALESCE(cb.debit_amount,0)) FILTER (WHERE cb.reference_type='FACTORY_POS_DEPOSIT'),0) AS deposit_amount,
        COALESCE(bool_and(cb.customer_id=ps.customer_id AND cb.currency=ps.currency_code),false) AS valid
      FROM customer_balances cb WHERE cb.company_id=ps.company_id AND cb.reference_id=ps.id
        AND cb.reference_type IN ('FACTORY_POS_SALE','FACTORY_POS_DEPOSIT')
    ) cb
    CROSS JOIN LATERAL (
      SELECT count(*) AS n, max(v.voucher_number) AS number, max(v.currency) AS currency,
        sum(e.revenue) AS revenue, bool_and(e.balance=0 AND e.entries>0) AS balanced
      FROM vouchers v
      CROSS JOIN LATERAL (
        SELECT COALESCE(sum(COALESCE(ve.credit_amount,0)-COALESCE(ve.debit_amount,0))
            FILTER (WHERE la.code='FACTORY_BALE_SALES_INCOME'),0) AS revenue,
          COALESCE(sum(COALESCE(ve.debit_amount,0)-COALESCE(ve.credit_amount,0)),0) AS balance,
          count(*) AS entries
        FROM voucher_entries ve
        LEFT JOIN ledger_accounts la ON la.company_id=v.company_id AND la.id=ve.ledger_account_id
        WHERE ve.company_id=v.company_id AND ve.voucher_id=v.id
      ) e
      WHERE v.company_id=ps.company_id AND v.voucher_number='FPOS-RCPT-'||ps.id::text
        AND v.deleted_at IS NULL AND NOT v.optional
    ) receipt
    ORDER BY ps.tx_date DESC,ps.id DESC
  `));
  if (rows.length > MAX_SALES) throw new HttpError(409, "Too many REF SAC sales for one report. Narrow the sales date range.");
  const sales: RefSacSaleRow[] = rows.map(row => {
    const data: RefSacSaleRow = {
      saleId: row.saleId, saleNumber: row.saleNumber, date: row.date,
      locationName: row.locationName, customerName: row.customerName, paymentType: row.paymentType,
      status: row.status, sackCount: row.sackCount, kg: row.kg,
      refSacRevenueUsd: row.refSacRevenueUsd, wholeSaleUsd: row.wholeSaleUsd,
      wholeLineTotalUsd: row.wholeLineTotalUsd, daybookUsd: row.daybookUsd,
      voucherRevenueUsd: row.voucherRevenueUsd, receiptNumber: row.receiptNumber,
      reconciliation: priceVisible ? classifyRefSacSaleEvidence(row) : "hidden",
    };
    const saleCurrency = row.saleCurrency;
    return { ...data,
      refSacRevenueUsd: priceVisible && saleCurrency==="USD" ? data.refSacRevenueUsd : null,
      wholeSaleUsd: priceVisible && saleCurrency==="USD" ? data.wholeSaleUsd : null, wholeLineTotalUsd: priceVisible && saleCurrency==="USD" ? data.wholeLineTotalUsd : null,
      daybookUsd: priceVisible ? data.daybookUsd : null, voucherRevenueUsd: priceVisible ? data.voucherRevenueUsd : null,
      receiptNumber: priceVisible ? data.receiptNumber : null,
      reconciliation: data.reconciliation,
    };
  });
  return { sales, salesSummary: summarizeRefSacSales(sales,priceVisible), salesExcludedByContainer: false };
}
