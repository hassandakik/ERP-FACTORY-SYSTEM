import type { Request } from "express";
import { z } from "zod";
import { STOCK_DETAIL_MAX_LINES, STOCK_DETAIL_PERIODS, STOCK_DETAIL_SECTIONS } from "@shared/stockSummaryProfitability";
import type { DetailRow } from "../../../services/reports/stock-summary-profitability/reportDetail";
import { HttpError } from "../../../lib/httpHandlers";
import { firstQueryValue, idListSchema, invalidRange, isoDateSchema } from "../stockInSalesFilters";

/** Group names can hold a comma, so each group is its own `group` parameter. */
const groupListSchema = z
  .preprocess(
    (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]),
    z.array(z.string().trim().max(200)).max(200, "Too many groups")
  )
  .transform((groups) => [...new Set(groups.map((group) => group.toUpperCase()))]);

const filterSchema = z.object({
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  companyIds: idListSchema,
  locationIds: idListSchema,
  groups: groupListSchema,
  search: z.string().trim().max(100, "Search is too long").default(""),
});

const invalidFilters = () => HttpError.coded(400, "STOCK_REPORT_FILTERS_INVALID");

export type StockSummaryFilters = z.infer<typeof filterSchema>;

const ROW_NAMES: ReadonlyArray<[RegExp, (id: number, rest: string) => DetailRow]> = [
  [/^item:([1-9]\d{0,8}):(.+)$/su, (companyId, rest) => ({ kind: "item", companyId, key: `${companyId}:${rest}` })],
  [/^company:([1-9]\d{0,8})$/u, (companyId) => ({ kind: "company", companyId })],
  [
    /^location:([1-9]\d{0,8}):([1-9]\d{0,8})$/u,
    (companyId, rest) => ({ kind: "location", companyId, locationId: Number(rest) }),
  ],
];

/** The row as the page names it: `group:AJ`, `item:1:item:9`, `company:1`, `location:1:5`, or nothing for the total. */
export function parseDetailRow(text: string | undefined): DetailRow {
  if (!text) return { kind: "total" };
  if (text.startsWith("group:")) return { kind: "group", key: text.slice("group:".length) };
  for (const [pattern, row] of ROW_NAMES) {
    const match = pattern.exec(text);
    if (match) return row(Number(match[1]), match[2] ?? "");
  }
  throw invalidFilters();
}

const detailSchema = z.object({
  section: z.enum(STOCK_DETAIL_SECTIONS).default("all"),
  every: z.enum(STOCK_DETAIL_PERIODS).default("day"),
  offset: z.coerce.number().int().min(0).max(5_000_000).default(0),
  limit: z.coerce.number().int().min(1).max(STOCK_DETAIL_MAX_LINES).default(100),
});

export function parseDetailRequest(query: Request["query"]) {
  const parsed = detailSchema.safeParse({
    section: firstQueryValue(query.section),
    every: firstQueryValue(query.every),
    offset: firstQueryValue(query.offset),
    limit: firstQueryValue(query.limit),
  });
  if (!parsed.success) throw invalidFilters();
  return { ...parsed.data, row: parseDetailRow(firstQueryValue(query.row)) };
}

export function parseStockSummaryFilters(query: Request["query"]): StockSummaryFilters {
  const parsed = filterSchema.safeParse({
    startDate: firstQueryValue(query.startDate),
    endDate: firstQueryValue(query.endDate),
    companyIds: query.companyIds,
    locationIds: query.locationIds,
    groups: query.group,
    search: firstQueryValue(query.search),
  });
  if (!parsed.success) throw invalidFilters();
  if (invalidRange(parsed.data.startDate, parsed.data.endDate)) {
    throw HttpError.coded(400, "STOCK_REPORT_DATES_REVERSED");
  }
  return parsed.data;
}
