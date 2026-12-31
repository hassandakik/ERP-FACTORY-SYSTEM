import type { Request } from "express";
import { z } from "zod";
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

export type StockSummaryFilters = z.infer<typeof filterSchema>;

export function parseStockSummaryFilters(query: Request["query"]): StockSummaryFilters {
  const parsed = filterSchema.safeParse({
    startDate: firstQueryValue(query.startDate),
    endDate: firstQueryValue(query.endDate),
    companyIds: query.companyIds,
    locationIds: query.locationIds,
    groups: query.group,
    search: firstQueryValue(query.search),
  });
  if (!parsed.success) {
    throw new HttpError(400, "Check the dates and filters of the report.", "STOCK_REPORT_FILTERS_INVALID");
  }
  if (invalidRange(parsed.data.startDate, parsed.data.endDate)) {
    throw new HttpError(400, "Start date cannot be after end date", "STOCK_REPORT_DATES_REVERSED");
  }
  return parsed.data;
}
