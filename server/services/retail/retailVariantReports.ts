import { sql, type SQL } from "drizzle-orm";
import { RETAIL_VARIANT_REPORT_DEFAULT_LIMIT } from "@shared/retailVariantReportLimit";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import type { ColumnHeaderFilters } from "@shared/columnHeaderFilters";
import {
  retailSalesReportFields,
  retailSalesReportKinds,
  retailStockReportFields,
  retailStockReportKinds,
  type RetailSalesReportField,
  type RetailStockReportField,
} from "@shared/retailVariantReportHeaders";
import {
  columnFacetSql,
  columnHeaderOrder,
  columnHeaderWhere,
  facetPage,
  headerSqlForDrizzle,
  type HeaderSqlColumns,
} from "../../lib/columnHeaderSql";
import { type RetailVariantReportFilters, variantWhere, salesReportSql } from "./salesReportSql";
export { type RetailVariantReportFilters } from "./salesReportSql";

/** Header rules (and an optional facet request) evaluated before the report's row cap. */
export interface VariantReportHeaderRequest<Field extends string> {
  headers?: ColumnHeaderFilters<Field>;
  facet?: { field: Field; search: string; offset: number };
  /** Validated IANA zone for date-valued rules; dates are compared as that zone's calendar day. */
  timeZone?: string;
}

/** Quantities as plain decimal text (5, 2.5), matching how the table shows them. */
const quantityText = (column: string) => `(${column})::float8::text`;

function stockReportColumns(timeZone = "UTC"): HeaderSqlColumns<RetailStockReportField> {
  // timeZone is checked against pg_timezone_names by the route before it reaches SQL.
  const zone = timeZone.replace(/'/g, "''");
  return {
    fields: retailStockReportFields,
    kinds: retailStockReportKinds,
    expressions: {
      brand: "brand",
      style: "style",
      color: "color",
      size: "size",
      barcode: "barcode",
      sku: "sku",
      quantity: quantityText("quantity"),
      locations: "NULLIF(locations, '')",
      lastSale: `to_char((last_sale_at AT TIME ZONE 'UTC') AT TIME ZONE '${zone}', 'YYYY-MM-DD')`,
    },
  };
}

const salesReportColumns: HeaderSqlColumns<RetailSalesReportField> = {
  fields: retailSalesReportFields,
  kinds: retailSalesReportKinds,
  expressions: {
    brand: "brand",
    style: "style",
    color: "color",
    size: "size",
    barcode: "barcode",
    sold: quantityText("sold_qty"),
    returned: quantityText("returned_qty"),
    net: quantityText("sold_qty - returned_qty"),
  },
};

function headerWhere<Field extends string>(
  columns: HeaderSqlColumns<Field>,
  request: VariantReportHeaderRequest<Field>
) {
  const { headers, facet } = request;
  return headerSqlForDrizzle((bind) => (headers ? columnHeaderWhere(columns, headers, bind, facet?.field) : "TRUE"));
}

/** Rows of a report query (which carries `report_order`) after header rules, then the cap. */
async function variantReportRows<Field extends string, Row extends Record<string, unknown>>(
  inner: SQL,
  limit: number,
  columns: HeaderSqlColumns<Field>,
  request: VariantReportHeaderRequest<Field>
): Promise<Row[]> {
  const order = sql.raw(columnHeaderOrder(columns, request.headers));
  const where = headerWhere(columns, request);
  const result = await db.execute(
    sql`WITH report AS (${inner}) SELECT * FROM report WHERE ${where} ORDER BY ${order}report_order LIMIT ${limit}`
  );
  return resultRows<Row>(result);
}

/** One facet page over the whole report (no cap), honouring every other header rule. */
async function variantReportFacet<Field extends string>(
  inner: SQL,
  columns: HeaderSqlColumns<Field>,
  request: VariantReportHeaderRequest<Field> & { facet: { field: Field; search: string; offset: number } }
) {
  const where = headerWhere(columns, request);
  const facetSql = headerSqlForDrizzle((bind) =>
    columnFacetSql(columns, { ...request.facet, source: "filtered" }, bind)
  );
  const result = await db.execute(
    sql`WITH report AS (${inner}), filtered AS (SELECT * FROM report WHERE ${where}), ${facetSql}`
  );
  return facetPage(resultRows<{ values?: unknown }>(result), request.facet.offset);
}

type FacetRequest<Field extends string> = VariantReportHeaderRequest<Field> & {
  facet: { field: Field; search: string; offset: number };
};

const numberValue = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

function stockStatus(filters: RetailVariantReportFilters): SQL {
  switch (filters.status) {
    case "in":
      return sql`HAVING COALESCE(SUM(i.quantity), 0) > 0`;
    case "out":
      return sql`HAVING COALESCE(SUM(i.quantity), 0) <= 0`;
    case "low":
      return sql`HAVING COALESCE(SUM(i.quantity), 0) > 0 AND COALESCE(SUM(i.quantity), 0) <= v.low_stock_threshold`;
    case "slow": {
      const days = Math.min(Math.max(filters.slowMovingDays ?? 60, 1), 3650);
      return sql`HAVING COALESCE(SUM(i.quantity), 0) > 0 AND (MAX(ls.last_sale_at) IS NULL OR MAX(ls.last_sale_at) < now() - (${days}::integer * interval '1 day'))`;
    }
    default:
      return sql``;
  }
}

type VariantRow = {
  variant_id: number;
  brand: string;
  style: string;
  color: string;
  size: string;
  barcode: string;
  sku: string | null;
};
type StockRow = VariantRow & {
  product_id: number;
  category: string;
  cost: string;
  selling_price: string;
  low_stock_threshold: string;
  quantity: string;
  stock_value: string;
  locations: string | null;
  last_sale_at: Date | string | null;
};
type SalesRow = VariantRow & { sold_qty: string; returned_qty: string; net_revenue: string; net_cost: string };
const rowLimit = (filters: RetailVariantReportFilters) =>
  Math.min(Math.max(filters.limit ?? RETAIL_VARIANT_REPORT_DEFAULT_LIMIT, 1), 10000);

/**
 * One row per exact variant (and per location when a location is chosen):
 * brand, style, color, size, barcode, SKU, stock, value and last sale.
 */
export async function getRetailStockReport(
  filters: RetailVariantReportFilters,
  request: VariantReportHeaderRequest<RetailStockReportField> = {}
) {
  const columns = stockReportColumns(request.timeZone);
  const rows = await variantReportRows<RetailStockReportField, StockRow>(
    stockReportSql(filters),
    rowLimit(filters),
    columns,
    request
  );
  return rows.map(stockReportRow);
}

export function getRetailStockReportFacet(
  filters: RetailVariantReportFilters,
  request: FacetRequest<RetailStockReportField>
) {
  return variantReportFacet(stockReportSql(filters), stockReportColumns(request.timeZone), request);
}

function stockReportSql(filters: RetailVariantReportFilters): SQL {
  const locationJoin = filters.locationId ? sql`AND i.location_id=${filters.locationId}` : sql``;
  const saleLocation = filters.locationId ? sql`AND location_id=${filters.locationId}` : sql``;
  return sql`WITH last_sales AS (
       SELECT variant_id, MAX(created_at) AS last_sale_at
       FROM retail_stock_movements
       WHERE company_id = ${filters.companyId} AND movement_type = 'sale' ${saleLocation}
       GROUP BY variant_id
     )
     SELECT
       v.id AS variant_id,
       p.id AS product_id,
       COALESCE(b.name, 'Other / No Brand') AS brand,
       p.name AS style,
       p.category,
       v.color,
       v.size,
       v.barcode,
       v.sku,
       v.cost,
       v.selling_price,
       v.low_stock_threshold,
       COALESCE(SUM(i.quantity), 0) AS quantity,
       COALESCE(SUM(i.quantity * CASE WHEN i.average_cost > 0 THEN i.average_cost ELSE v.cost END), 0) AS stock_value,
       STRING_AGG(l.name || ': ' || TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM i.quantity::text)), ', ' ORDER BY l.name)
         FILTER (WHERE i.quantity <> 0) AS locations,
       MAX(ls.last_sale_at) AS last_sale_at,
       ROW_NUMBER() OVER (ORDER BY LOWER(COALESCE(b.name, '')), LOWER(p.name), LOWER(v.color), v.size) AS report_order
     FROM retail_product_variants v
     JOIN retail_products p ON p.id = v.product_id AND p.company_id = v.company_id
     LEFT JOIN retail_brands b ON b.id = p.brand_id AND b.company_id = p.company_id
     LEFT JOIN retail_variant_inventory i ON i.variant_id = v.id AND i.company_id = v.company_id ${locationJoin}
     LEFT JOIN locations l ON l.id = i.location_id AND l.company_id = v.company_id
     LEFT JOIN last_sales ls ON ls.variant_id = v.id
     WHERE ${variantWhere(filters)}
     GROUP BY v.id, p.id, b.name
     ${stockStatus(filters)}`;
}

function stockReportRow(row: StockRow) {
  return {
    variantId: row.variant_id,
    productId: row.product_id,
    brand: row.brand,
    style: row.style,
    category: row.category,
    color: row.color,
    size: row.size,
    barcode: row.barcode,
    sku: row.sku,
    cost: numberValue(row.cost),
    sellingPrice: numberValue(row.selling_price),
    lowStockThreshold: numberValue(row.low_stock_threshold),
    quantity: numberValue(row.quantity),
    stockValue: numberValue(row.stock_value),
    locations: row.locations ?? "",
    lastSaleAt: row.last_sale_at ? new Date(row.last_sale_at).toISOString() : null,
  };
}

/** Sold / returned / net quantity, revenue, cost and profit per exact variant in a period. */
export async function getRetailVariantSalesReport(
  filters: RetailVariantReportFilters,
  request: VariantReportHeaderRequest<RetailSalesReportField> = {}
) {
  const rows = await variantReportRows<RetailSalesReportField, SalesRow>(
    salesReportSql(filters),
    rowLimit(filters),
    salesReportColumns,
    request
  );
  return rows.map(salesReportRow);
}

export function getRetailVariantSalesReportFacet(
  filters: RetailVariantReportFilters,
  request: FacetRequest<RetailSalesReportField>
) {
  return variantReportFacet(salesReportSql(filters), salesReportColumns, request);
}

function salesReportRow(row: SalesRow) {
  const netRevenue = numberValue(row.net_revenue);
  const netCost = numberValue(row.net_cost);
  return {
    variantId: row.variant_id,
    brand: row.brand,
    style: row.style,
    color: row.color,
    size: row.size,
    barcode: row.barcode,
    sku: row.sku,
    soldQuantity: numberValue(row.sold_qty),
    returnedQuantity: numberValue(row.returned_qty),
    netQuantity: numberValue(row.sold_qty) - numberValue(row.returned_qty),
    netRevenue,
    netCost,
    profit: netRevenue - netCost,
  };
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  // Neutralize spreadsheet formula injection and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: Array<Record<string, unknown>>, columns: Array<{ key: string; label: string }>): string {
  const lines = [columns.map((column) => csvCell(column.label)).join(",")];
  for (const row of rows) lines.push(columns.map((column) => csvCell(row[column.key])).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
