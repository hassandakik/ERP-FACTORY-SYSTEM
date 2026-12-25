// Extracted from ./stockInSalesReportRoutes.ts
import { z } from "zod";
import {
  resolveStockInSalesLocationIds,
  StockInSalesLocationAccessError,
} from "../../services/reports/stockInSalesLocationAccess";

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
  }, "Date is invalid");

export const idListSchema = z
  .preprocess(
    (value) => {
      if (value === undefined || value === null || value === "") return [];
      const values = Array.isArray(value) ? value : [value];
      return values
        .flatMap((entry) => String(entry).split(","))
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map(Number);
    },
    z.array(z.number().int().positive()).max(100, "Too many filter values")
  )
  .transform((ids) => Array.from(new Set(ids)));

export const reportQuerySchema = z.object({
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  grouping: z.enum(["daily", "monthly", "yearly"]).default("daily"),
  profitFilter: z.enum(["all", "positive", "negative"]).default("all"),
  locationIds: idListSchema,
  stockGroupIds: idListSchema,
  search: z.string().trim().max(100, "Search is too long").optional(),
});

export const detailQuerySchema = z.object({
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  locationIds: idListSchema,
  stockGroupIds: idListSchema,
  search: z.string().trim().max(100, "Search is too long").optional(),
  stockInPage: z.coerce.number().int().positive().max(100_000).default(1),
  stockOutPage: z.coerce.number().int().positive().max(100_000).default(1),
  limit: z.coerce.number().int().min(25).max(250).default(100),
  exportAll: z.preprocess((value) => value === "true" || value === "1" || value === true, z.boolean()).default(false),
});

export function firstQueryValue(value: unknown): string | undefined {
  if (Array.isArray(value)) return value.length > 0 ? String(value[0]) : undefined;
  if (typeof value === "string") return value;
  return undefined;
}

export function invalidRange(startDate: string | undefined, endDate: string | undefined): boolean {
  return !!startDate && !!endDate && startDate > endDate;
}

export function locationAccessResponse(error: unknown, res: import("express").Response): boolean {
  if (!(error instanceof StockInSalesLocationAccessError)) return false;
  res.status(error.statusCode).json({ message: error.message });
  return true;
}

export async function resolveRequestLocationIds(
  req: import("express").Request,
  requestedLocationIds: number[]
): Promise<number[]> {
  const companyId = req.session.currentCompanyId;
  const userId = req.session.userId;
  const role = req.session.currentRole;
  if (!companyId || !userId || !role) {
    throw new StockInSalesLocationAccessError("An active company session is required");
  }

  return resolveStockInSalesLocationIds({
    companyId,
    userId,
    role,
    currentLocationId: req.session.currentLocationId,
    requestedLocationIds,
  });
}

export function needsCompleteContext(
  complete: boolean,
  context: import("../../services/security/activeCompanyPermissionContext").ActiveCompanyPermissionContext | null
) {
  return complete && !context;
}

export function buildParsed(req: import("express").Request, offlinePages: boolean) {
  return detailQuerySchema.safeParse({
    startDate: firstQueryValue(req.query.startDate),
    endDate: firstQueryValue(req.query.endDate),
    locationIds: req.query.locationIds ?? req.query.locationId,
    stockGroupIds: req.query.stockGroupIds ?? req.query.stockGroupId,
    search: firstQueryValue(req.query.search),
    stockInPage: offlinePages ? "1" : firstQueryValue(req.query.stockInPage),
    stockOutPage: offlinePages ? "1" : firstQueryValue(req.query.stockOutPage),
    limit: firstQueryValue(req.query.limit),
    exportAll: offlinePages ? false : req.query.exportAll,
  });
}

export function unsupportedOfflineScope(query: import("express").Request["query"]): boolean {
  const allowed = new Set([
    "profile",
    "startDate",
    "endDate",
    "locationIds",
    "locationId",
    "stockGroupIds",
    "stockGroupId",
    "search",
    "limit",
  ]);
  return Object.keys(query).some((key) => !allowed.has(key));
}

export function requestedOutsideAssignedScope(assignedLocationId: number | null, requested: number[]): boolean {
  return assignedLocationId !== null && requested.some((id) => id !== assignedLocationId);
}

export function outsideAssignedScope(assignedLocationId: number | null | undefined, locationIds: number[]): boolean {
  if (assignedLocationId == null) return false;
  // Exactly the assigned location and nothing else; anything that is not a list is refused.
  return !Array.isArray(locationIds) || locationIds.length !== 1 || locationIds[0] !== assignedLocationId;
}

export function offlinePageSizeSupported(limit: number): boolean {
  return [25, 50, 100].includes(limit);
}

export async function resolveDetailLocationIds(
  req: import("express").Request,
  context: import("../../services/security/activeCompanyPermissionContext").ActiveCompanyPermissionContext | null,
  requested: number[]
) {
  const locationIds = context
    ? await resolveStockInSalesLocationIds({
        companyId: context.companyId,
        userId: context.userId,
        role: context.role,
        currentLocationId: context.assignedLocationId,
        requestedLocationIds: context.assignedLocationId === null ? requested : [context.assignedLocationId],
      })
    : await resolveRequestLocationIds(req, requested);
  return locationIds;
}
