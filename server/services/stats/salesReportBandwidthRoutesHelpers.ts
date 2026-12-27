// Extracted from server/routes/stats/salesReportBandwidthRoutes.ts
import { normalizeSearchText } from "@shared/searchNormalization";
import { pool } from "../../db";
import { retailReportLinesSql } from "./retailSalesReportSource";

export type Grouping = "daily" | "monthly" | "yearly";

export type ProfitFilter = "all" | "positive" | "negative";

export type CompanyOption = {
  id: number;
  code: string;
  name: string;
};

export type SummaryParams = {
  startDate?: string;
  endDate?: string;
  grouping: Grouping;
  mergeView: boolean;
  profitFilter: ProfitFilter;
  search: string;
  locationIds: number[];
  stockGroupIds: number[];
  stockGroupNames: string[];
};

export type SummaryGroup = {
  date: string;
  dateKey: string;
  displayDate: string;
  totalSales: number;
  totalCost: number;
  totalConfiguredCost: number;
  costProfit: number;
  configuredProfit: number;
  itemCount: number;
  totalQty: number;
  isCreditSale: boolean;
  hasMixedSales: boolean;
  items: never[];
};

function dateKeyExpression(grouping: Grouping): string {
  if (grouping === "monthly") return `TO_CHAR(r.voucher_date::date, 'YYYY-MM')`;
  if (grouping === "yearly") return `TO_CHAR(r.voucher_date::date, 'YYYY')`;
  return `TO_CHAR(r.voucher_date::date, 'YYYY-MM-DD')`;
}

export async function buildSalesSummary(companyIds: number[], params: SummaryParams): Promise<SummaryGroup[]> {
  if (companyIds.length === 0) return [];

  const values: unknown[] = [];
  const bind = (value: unknown): string => {
    values.push(value);
    return `$${values.length}`;
  };

  const companyIdsParam = bind(companyIds);
  const conditions = ["TRUE"];
  if (params.startDate) conditions.push(`r.voucher_date >= ${bind(params.startDate)}::date`);
  if (params.endDate) conditions.push(`r.voucher_date <= ${bind(params.endDate)}::date`);
  if (params.locationIds.length > 0) conditions.push(`r.location_id = ANY(${bind(params.locationIds)}::int[])`);
  if (params.stockGroupIds.length > 0) {
    conditions.push(`r.stock_group_id = ANY(${bind(params.stockGroupIds)}::int[])`);
  }
  if (params.stockGroupNames.length > 0) {
    conditions.push(`r.stock_group_name = ANY(${bind(params.stockGroupNames)}::text[])`);
  }
  if (params.search) {
    const needle = `%${params.search.toLowerCase()}%`;
    const compactNeedle = `%${normalizeSearchText(params.search)}%`;
    conditions.push(
      `(
        LOWER(COALESCE(r.stock_item_name, '')) LIKE ${bind(needle)}
        OR LOWER(COALESCE(r.location_name, '')) LIKE ${bind(needle)}
        OR regexp_replace(lower(COALESCE(r.stock_item_name, '')), '[^[:alnum:]]+', '', 'g') LIKE ${bind(compactNeedle)}
        OR regexp_replace(lower(COALESCE(r.location_name, '')), '[^[:alnum:]]+', '', 'g') LIKE ${bind(compactNeedle)}
      )`
    );
  }

  const dateKey = dateKeyExpression(params.grouping);
  const creditProjection = params.mergeView
    ? `'all'::text AS "creditBucket"`
    : `CASE WHEN r.is_credit_sale THEN 'credit' ELSE 'cash' END AS "creditBucket"`;
  const creditGroupBy = params.mergeView ? "" : ", r.is_credit_sale";
  const erpConfiguredPrice = `CASE
    WHEN COALESCE(price.selling_price, si.selling_price, 0)::numeric > 0
      THEN COALESCE(price.selling_price, si.selling_price)::numeric
    ELSE COALESCE(sales.selling_price, 0)::numeric
  END`;

  const query = `
    WITH retail_lines AS (${retailReportLinesSql(companyIdsParam)}),
    report_lines AS (
      SELECT
        v.voucher_date::date AS voucher_date, v.location_id,
        COALESCE(l.name, v.location_name) AS location_name,
        si.name AS stock_item_name, si.stock_group_id, sg.name AS stock_group_name,
        COALESCE(sales.quantity, 0)::numeric AS quantity,
        COALESCE(sales.total_sales, 0)::numeric AS total_sales,
        COALESCE(sales.total_cost, 0)::numeric AS total_cost,
        (${erpConfiguredPrice}) * COALESCE(sales.quantity, 0)::numeric AS configured_cost,
        (COALESCE(sales.selling_price, 0)::numeric - (${erpConfiguredPrice}))
          * COALESCE(sales.quantity, 0)::numeric AS configured_profit,
        COALESCE(v.is_credit_sale, FALSE) AS is_credit_sale
      FROM sales_items sales
      INNER JOIN vouchers v ON sales.voucher_id = v.id
      INNER JOIN stock_items si ON sales.stock_item_id = si.id
      LEFT JOIN stock_groups sg ON si.stock_group_id = sg.id
      LEFT JOIN locations l ON v.location_id = l.id
      LEFT JOIN stock_item_location_prices price
        ON price.stock_item_id = sales.stock_item_id
        AND price.location_id = COALESCE(
          (SELECT lpg.master_location_id FROM location_price_groups lpg
           WHERE lpg.company_id = v.company_id AND lpg.follower_location_id = v.location_id
           ORDER BY lpg.id LIMIT 1), v.location_id
        )
      WHERE v.company_id = ANY(${companyIdsParam}::int[]) AND v.optional = FALSE AND v.deleted_at IS NULL
      UNION ALL
      SELECT voucher_date, location_id, location_name, stock_item_name, stock_group_id, stock_group_name,
        quantity, total_sales, total_cost, configured_price * quantity,
        total_sales - configured_price * quantity, is_credit_sale
      FROM retail_lines
    ),
    grouped AS (
      SELECT
        ${dateKey} AS "dateKey",
        ${creditProjection},
        COUNT(*)::int AS "itemCount",
        COALESCE(SUM(r.quantity), 0)::float8 AS "totalQty",
        COALESCE(SUM(r.total_sales), 0)::float8 AS "totalSales",
        COALESCE(SUM(r.total_cost), 0)::float8 AS "totalCost",
        COALESCE(SUM(r.total_sales - r.total_cost), 0)::float8 AS "costProfit",
        COALESCE(SUM(r.configured_cost), 0)::float8 AS "totalConfiguredCost",
        COALESCE(SUM(r.configured_profit), 0)::float8 AS "configuredProfit",
        BOOL_AND(r.is_credit_sale) AS "isCreditSale",
        (BOOL_OR(r.is_credit_sale) AND BOOL_OR(NOT r.is_credit_sale)) AS "hasMixedSales"
      FROM report_lines r
      WHERE ${conditions.join(" AND ")}
      GROUP BY ${dateKey}${creditGroupBy}
    )
    SELECT * FROM grouped
    ORDER BY "dateKey" DESC, "isCreditSale" DESC
  `;

  const result = await pool.query(query, values);
  const rows = result.rows.map((row: Record<string, unknown>): SummaryGroup => {
    const cleanDateKey = String(row.dateKey || "");
    const isCreditSale = Boolean(row.isCreditSale);
    return {
      date: !params.mergeView && isCreditSale ? `${cleanDateKey}-credit` : cleanDateKey,
      dateKey: cleanDateKey,
      displayDate: cleanDateKey,
      totalSales: Number(row.totalSales || 0),
      totalCost: Number(row.totalCost || 0),
      totalConfiguredCost: Number(row.totalConfiguredCost || 0),
      costProfit: Number(row.costProfit || 0),
      configuredProfit: Number(row.configuredProfit || 0),
      itemCount: Number(row.itemCount || 0),
      totalQty: Number(row.totalQty || 0),
      isCreditSale,
      hasMixedSales: Boolean(row.hasMixedSales),
      items: [],
    };
  });

  if (params.profitFilter === "positive") return rows.filter((row) => row.costProfit >= 0);
  if (params.profitFilter === "negative") return rows.filter((row) => row.costProfit < 0);
  return rows;
}
