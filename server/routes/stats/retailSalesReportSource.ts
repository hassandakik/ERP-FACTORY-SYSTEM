import { pool } from "../../db";

/**
 * Read-only adapter for native Retail POS sale lines. Retail checkout writes a
 * Journal voucher, not ERP sales_items. Never synthesize ledger or stock rows.
 * Match the existing sales report's sales-only basis: canceled sales are
 * excluded, while separate return/refund events remain in retail history.
 * Revenue excludes tax and uses the immutable checkout line totals and costs.
 *
 * companyIdsParameter is an internally generated positional SQL parameter,
 * never request text. Every join is constrained to the owning company.
 */
export function retailReportLinesSql(companyIdsParameter: string): string {
  return `
    SELECT
      s.company_id,
      -i.id AS id,
      COALESCE(v.id, -s.id) AS voucher_id,
      COALESCE(v.voucher_number, 'RETAIL-SALE-' || s.id::text) AS voucher_number,
      COALESCE(v.voucher_date::date, s.created_at::date) AS voucher_date,
      s.location_id,
      l.name AS location_name,
      l.code AS location_code,
      -i.variant_id AS stock_item_id,
      pv.barcode AS stock_item_code,
      concat_ws(' / ', p.name, pv.color, pv.size) AS stock_item_name,
      NULL::integer AS stock_group_id,
      p.category AS stock_group_name,
      i.quantity::numeric AS quantity,
      i.unit_price::numeric AS selling_price,
      CASE WHEN i.original_unit_price > 0 THEN i.original_unit_price ELSE i.unit_price END AS configured_price,
      i.unit_cost::numeric AS cost_price,
      (i.line_total - i.tax_amount)::numeric AS total_sales,
      round(i.unit_cost * i.quantity, 6) AS total_cost,
      COALESCE(tenders.is_credit_sale, FALSE) AS is_credit_sale,
      s.customer_name,
      tenders.payment_account_name,
      i.created_at,
      s.created_at AS sale_created_at
    FROM retail_pos_sales s
    JOIN retail_pos_sale_items i ON i.sale_id = s.id AND i.company_id = s.company_id
    JOIN retail_product_variants pv ON pv.id = i.variant_id AND pv.company_id = s.company_id
    JOIN retail_products p ON p.id = pv.product_id AND p.company_id = s.company_id
    LEFT JOIN locations l ON l.id = s.location_id AND l.company_id = s.company_id
    LEFT JOIN vouchers v ON v.id = s.accounting_voucher_id AND v.company_id = s.company_id
      AND v.optional = FALSE AND v.deleted_at IS NULL
    LEFT JOIN LATERAL (
      SELECT
        BOOL_OR(pay.method = 'credit') AS is_credit_sale,
        string_agg(DISTINCT COALESCE(
          la.name, ba.name,
          CASE WHEN pay.method = 'credit' THEN 'Customer Credit Account' ELSE initcap(pay.method) END
        ), ', ') AS payment_account_name
      FROM retail_pos_payments pay
      LEFT JOIN ledger_accounts la ON la.id = pay.ledger_account_id AND la.company_id = s.company_id
      LEFT JOIN bank_accounts ba ON ba.id = pay.bank_account_id AND ba.company_id = s.company_id
      WHERE pay.sale_id = s.id AND pay.company_id = s.company_id AND pay.payment_type = 'payment'
    ) tenders ON TRUE
    WHERE s.company_id = ANY(${companyIdsParameter}::int[]) AND s.status = 'completed'
  `;
}

type RetailReportFilters = {
  startDate?: unknown;
  endDate?: unknown;
  locationId?: unknown;
  stockItemId?: unknown;
  stockGroupId?: unknown;
  stockGroupName?: unknown;
  isCreditSale?: boolean;
};

function retailReportQuery(companyIds: number[], filters: RetailReportFilters) {
  const values: unknown[] = [companyIds];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const conditions: string[] = [];
  if (filters.startDate) conditions.push(`voucher_date >= ${bind(filters.startDate)}::date`);
  if (filters.endDate) conditions.push(`voucher_date <= ${bind(filters.endDate)}::date`);
  if (filters.locationId === "-1" || filters.locationId === -1) {
    conditions.push("is_credit_sale");
  } else if (filters.locationId) {
    conditions.push(`location_id = ${bind(filters.locationId)}::int`);
  }
  if (filters.isCreditSale !== undefined) conditions.push(`is_credit_sale = ${bind(filters.isCreditSale)}::boolean`);
  if (filters.stockItemId) conditions.push(`stock_item_id = ${bind(filters.stockItemId)}::int`);
  if (filters.stockGroupId) conditions.push(`stock_group_id = ${bind(filters.stockGroupId)}::int`);
  if (filters.stockGroupName) conditions.push(`stock_group_name = ${bind(filters.stockGroupName)}::text`);
  return {
    cte: `WITH retail_lines AS (${retailReportLinesSql("$1")}),
      filtered AS (SELECT * FROM retail_lines${conditions.length ? " WHERE " + conditions.join(" AND ") : ""})`,
    values,
  };
}

/** Raw rows used by the existing detail and Excel report clients. */
export async function loadRetailSalesReportRows(companyId: number, filters: RetailReportFilters) {
  const { cte, values } = retailReportQuery([companyId], filters);
  const result = await pool.query(
    `
    ${cte}
    SELECT id, voucher_id AS "voucherId", voucher_number AS "voucherNumber",
      voucher_date::text AS "voucherDate", location_id AS "locationId", location_name AS "locationName",
      stock_item_id AS "stockItemId", stock_item_code AS "stockItemCode", stock_item_name AS "stockItemName",
      stock_group_id AS "stockGroupId", stock_group_name AS "stockGroupName", quantity::text,
      selling_price::text AS "actualSellingPrice", configured_price::text AS "configuredSellingPrice",
      cost_price::text AS "costPrice", total_sales::text AS "totalSales", total_cost::text AS "totalCost",
      (total_sales - total_cost)::text AS "costProfit",
      (configured_price * quantity)::float8 AS "totalConfiguredCost",
      (total_sales - configured_price * quantity)::float8 AS "configuredProfit",
      CASE WHEN total_sales > 0 THEN ((total_sales - total_cost) / total_sales * 100)::float8 ELSE 0 END AS "costProfitPercentage",
      CASE WHEN configured_price * quantity > 0 THEN
        ((total_sales - configured_price * quantity) / (configured_price * quantity) * 100)::float8 ELSE 0 END AS "configuredProfitPercentage",
      is_credit_sale AS "isCreditSale", customer_name AS "customerName", created_at AS "createdAt"
    FROM filtered ORDER BY voucher_date, id
  `,
    values
  );
  return result.rows;
}

/** Keep the Analytics location rollup on the same retail line basis as Sales Report. */
export async function loadRetailLocationSales(companyId: number, filters: RetailReportFilters) {
  const { cte, values } = retailReportQuery([companyId], filters);
  const result = await pool.query<{
    locationId: number;
    locationName: string | null;
    locationCode: string | null;
    isCreditSale: boolean;
    totalQuantity: string;
    totalSales: string;
    totalTransactions: string;
    usdSaleAmounts: string[];
  }>(
    `
    ${cte},
    sale_totals AS (
      SELECT location_id, location_name, location_code, is_credit_sale, voucher_id,
        sum(quantity) AS quantity, sum(total_sales) AS total_sales
      FROM filtered GROUP BY location_id, location_name, location_code, is_credit_sale, voucher_id
    )
    SELECT location_id AS "locationId", location_name AS "locationName",
      location_code AS "locationCode", is_credit_sale AS "isCreditSale",
      sum(quantity)::text AS "totalQuantity", sum(total_sales)::text AS "totalSales",
      count(*)::text AS "totalTransactions",
      array_agg(total_sales::text) AS "usdSaleAmounts"
    FROM sale_totals GROUP BY location_id, location_name, location_code, is_credit_sale
  `,
    values
  );
  return result.rows;
}

export async function loadRetailSalesTransactions(companyId: number, filters: RetailReportFilters) {
  const { cte, values } = retailReportQuery([companyId], filters);
  const result = await pool.query(
    `
    ${cte}
    SELECT voucher_id AS id, voucher_number AS "voucherNumber", voucher_date::text AS "voucherDate",
      sale_created_at AS "createdAt", customer_name AS "customerName",
      payment_account_name AS "paymentAccountName", NULL::text AS "cashAccountName",
      'Retail POS sale' AS description, sum(total_sales)::float8 AS "totalAmount",
      sum(quantity)::float8 AS "totalQuantity", count(*)::int AS "itemCount",
      json_agg(json_build_object('id', id, 'voucherId', voucher_id, 'stockItemId', stock_item_id,
        'stockItemName', stock_item_name, 'quantity', quantity::text,
        'sellingPrice', selling_price::text, 'totalSales', total_sales::text) ORDER BY id) AS items
    FROM filtered
    GROUP BY voucher_id, voucher_number, voucher_date, sale_created_at, customer_name, payment_account_name
    ORDER BY voucher_date DESC, sale_created_at DESC
  `,
    values
  );
  return result.rows;
}
