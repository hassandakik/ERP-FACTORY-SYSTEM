/** The records behind a number: produced bales, bales in stock, or the rows of one data check. */
import { sql, type SQL } from "drizzle-orm";
import type { IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { DetailPage, ReportColumn, ReportRow } from "@shared/factoryIntelligence/report";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { bucketLabels, bucketSql, UNKNOWN_BUCKET } from "./agingReport";
import { baleCte, type BaleFilters } from "./baleSql";
import { loadCheckRows } from "./integrityChecks";
import { visibleChecks } from "./integrityCatalog";
import { col } from "./reportBuilder";
import type { ReportContext } from "./reportContext";
import { stockCte } from "./stockSql";

export interface DetailRequest {
  filters: Record<string, string>;
  search: string;
  sort: string;
  descending: boolean;
  page: number;
  pageSize: number;
}

const contains = (search: string) => `%${search.replace(/[\\%_]/g, "\\$&")}%`;

function toCells(columns: ReportColumn[], row: Record<string, unknown>): ReportRow {
  const numeric = new Set(["kg", "money", "rate", "days", "bales"]);
  return Object.fromEntries(
    columns.flatMap(({ id, kind, hrefKey }) => {
      const value = row[id] ?? null;
      const cell = value !== null && numeric.has(kind) ? Number(value) : (value as string | number | null);
      return [[id, cell], ...(hrefKey ? [[hrefKey, (row[hrefKey] ?? null) as string | null]] : [])];
    })
  );
}

async function pageOf(
  columns: ReportColumn[],
  source: SQL,
  request: DetailRequest,
  fallback: string
): Promise<DetailPage> {
  const sort = columns.some((column) => column.id === request.sort) ? request.sort : fallback;
  const direction = sql.raw(request.descending ? "DESC NULLS LAST" : "ASC NULLS LAST");
  const rows = resultRows(
    await db.execute(sql`${source} SELECT detail.*, COUNT(*) OVER () AS total_rows FROM detail
      ORDER BY ${sql.identifier(sort)} ${direction}, id LIMIT ${request.pageSize} OFFSET ${(request.page - 1) * request.pageSize}`)
  );
  return {
    columns,
    rows: rows.map((row) => toCells(columns, row)),
    total: Number(rows[0]?.total_rows ?? 0),
    page: request.page,
    pageSize: request.pageSize,
  };
}

const PRODUCED_FILTERS = [
  "day",
  "item",
  "category",
  "grade",
  "batch",
  "worker",
  "department",
  "machine",
  "destination",
  "hour",
] as const;

function producedBales(context: ReportContext, request: DetailRequest) {
  const filters: BaleFilters = Object.fromEntries(
    PRODUCED_FILTERS.flatMap((name) => (request.filters[name] === undefined ? [] : [[name, request.filters[name]]]))
  );
  const columns = [
    col("reference", "Barcode"),
    col("item", "Article code"),
    col("item_name", "Item"),
    col("category", "Category"),
    col("grade", "Grade"),
    col("day", "Production date", "date"),
    col("kg", "KG", "kg"),
    ...(context.selling ? [col("price", "Price", "money")] : []),
    ...(context.costs ? [col("cost", "Recorded cost", "money")] : []),
    col("batch", "Mix batch"),
    col("worker", "Worker"),
    col("department", "Department"),
    col("machine", "Machine"),
    col("destination", "Destination"),
    col("status", "Status"),
  ];
  const search = request.search
    ? sql`WHERE CONCAT_WS(' ', reference, item, item_name, batch, worker) ILIKE ${contains(request.search)}`
    : sql``;
  const source = sql`WITH ${baleCte(context, filters)}, listed AS (
    SELECT bale.id, reference_number AS reference, item, item_name, category, grade, day::text AS day, kg, price, cost,
           (SELECT COALESCE(NULLIF(mb.batch_code, ''), NULLIF(mb.name, ''), 'Batch ' || mb.id) FROM factory_mix_batches mb
             WHERE mb.id = mix_batch_id AND mb.company_id = ${context.companyId}) AS batch,
           worker_name AS worker, department, machine, destination, status FROM bale
  ), detail AS (SELECT * FROM listed ${search})`;
  return pageOf(columns, source, request, "day");
}

const baleHistoryLink = (reference: unknown) =>
  typeof reference === "string" ? `/factory/barcode-lookup?ref=${encodeURIComponent(reference)}` : null;

async function stockBales(context: ReportContext, request: DetailRequest): Promise<DetailPage> {
  const labels = bucketLabels(context.config.aging.bucketEnds);
  const where: SQL[] = [sql`TRUE`];
  for (const name of ["item", "category", "grade", "location"] as const)
    if (request.filters[name] !== undefined) where.push(sql`stock.${sql.raw(name)} = ${request.filters[name]}`);
  const { bucket } = request.filters;
  if (bucket === UNKNOWN_BUCKET) where.push(sql`made_on IS NULL`);
  else if (bucket !== undefined) where.push(sql`${bucketSql(context)} = ${labels.indexOf(bucket)}`);
  if (request.search)
    where.push(sql`CONCAT_WS(' ', reference_number, item, item_name, location) ILIKE ${contains(request.search)}`);
  const columns = [
    col("reference", "Barcode"),
    col("item", "Article code"),
    col("item_name", "Item"),
    col("category", "Category"),
    col("grade", "Grade"),
    col("made", "Original production date", "date"),
    col("entered", "Stock entry date", "date"),
    col("location", "Warehouse or location"),
    col("quantity", "Quantity", "bales"),
    col("kg", "KG", "kg"),
    col("age", "Age in days", "days"),
    col("aging", "Aging status"),
    ...(context.costs ? [col("cost", "Cost value", "money")] : []),
    ...(context.selling ? [col("price", "Selling value", "money")] : []),
    col("status", "Stock status"),
    col("moved", "Last movement", "date"),
    col("history", "History", "text", { hrefKey: "history_link" }),
  ];
  const label = sql`CASE WHEN made_on IS NULL THEN ${UNKNOWN_BUCKET} ELSE (ARRAY[${sql.join(
    labels.map((name) => sql`${name}`),
    sql`, `
  )}]::text[])[${bucketSql(context)} + 1] END`;
  const source = sql`WITH ${stockCte(context)}, detail AS (
    SELECT stock.id, reference_number AS reference, item, item_name, category, grade, made_on::text AS made, entered_on::text AS entered,
           location, 1 AS quantity, kg, (${context.to}::date - made_on) AS age, ${label} AS aging, cost, price, status,
           GREATEST(entered_on, (SELECT MAX(t.transfer_date) FROM bale_transfer_items i JOIN bale_transfers t ON t.id = i.transfer_id
              AND t.company_id = ${context.companyId} WHERE i.production_bale_id = stock.id AND t.transfer_date <= ${context.to}::date))::text AS moved,
           CASE WHEN reference_number IS NOT NULL THEN 'Open history' END AS history
      FROM stock WHERE ${sql.join(where, sql` AND `)}
  )`;
  const found = await pageOf(columns, source, request, "age");
  // A typed reference may hold characters that would end the query string.
  const rows = found.rows.map((row) => ({ ...row, history_link: baleHistoryLink(row.reference) }));
  return { ...found, rows };
}

async function checkRows(context: ReportContext, request: DetailRequest): Promise<DetailPage> {
  const check = visibleChecks(context).find((entry) => entry.id === request.filters.check);
  const columns = [
    col("reference", "Barcode or reference", "text", { hrefKey: "link" }),
    col("item", "Item"),
    col("day", "Date", "date"),
    col("batch", "Mix batch"),
    col("kg", "KG", "kg"),
    col("detail", "Details"),
    col("who", "Responsible"),
    col("cause", "Likely cause"),
    col("action", "What to do"),
  ];
  const { page, pageSize } = request;
  if (!check) return { columns, rows: [], total: 0, page, pageSize };
  const found = await loadCheckRows(context, check, { limit: pageSize, offset: (page - 1) * pageSize });
  return { columns, ...found, page, pageSize };
}

export function detailPage(
  context: ReportContext,
  feature: IntelligenceFeatureKey,
  request: DetailRequest
): Promise<DetailPage> {
  if (feature === "balance-control" && request.filters.check !== undefined) return checkRows(context, request);
  if (feature === "stock-aging" || feature === "dead-stock") return stockBales(context, request);
  return producedBales(context, request);
}
