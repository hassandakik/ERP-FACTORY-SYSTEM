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

const invalidFilters = () =>
  new HttpError(400, "Check the dates and filters of the report.", "STOCK_REPORT_FILTERS_INVALID");

export type StockSummaryFilters = z.infer<typeof filterSchema>;

const wholeNumber = (text: string | undefined) => (text !== undefined && /^\d{1,9}$/.test(text) ? Number(text) : NaN);

/** The row as the page names it: `group:AJ`, `item:1:item:9`, `company:1`, `location:1:5`, or nothing for the total. */
export function parseDetailRow(text: string | undefined): DetailRow {
  if (!text) return { kind: "total" };
  const [kind, ...rest] = text.split(":");
  const key = rest.join(":");
  const [companyId, locationId] = rest.map(wholeNumber);
  if (kind === "group") return { kind, key };
  if (kind === "item" && rest.length > 1 && companyId > 0) return { kind, companyId, key };
  if (kind === "company" && rest.length === 1 && companyId > 0) return { kind, companyId };
  if (kind === "location" && rest.length === 2 && companyId > 0 && locationId > 0)
    return { kind, companyId, locationId };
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
    throw new HttpError(400, "Start date cannot be after end date", "STOCK_REPORT_DATES_REVERSED");
  }
  return parsed.data;
}
