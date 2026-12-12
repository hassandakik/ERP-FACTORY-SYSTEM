// Extracted from ./stockInSalesReportRoutes.ts
import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireNonPOS } from "../../auth";
import { logger } from "../../lib/logger";
import { requirePageAccess } from "../../lib/permissionMiddleware";
import { completeHistoryRequested, serveCompleteHistory, sendHistoryCapacityError, assertHistoryCapacity } from "../../lib/completeHistorySnapshot";
import { withHistoryReadSnapshot } from "../../lib/withHistoryReadSnapshot";
import { requireErpFinancialReportAccess } from "../../services/security/filterReportReadAccess";
import { getStockInSalesDetail } from "../../services/reports/stockInSalesDetailService";
import {
  resolveStockInSalesLocationIds,
  StockInSalesLocationAccessError,
} from "../../services/reports/stockInSalesLocationAccess";
import {
  applyOutboundBreakdown,
  getStockInSalesOutboundBreakdown,
} from "../../services/reports/stockInSalesOutboundBreakdown";
import {
  attachStockInSalesReconciliation,
  getStockInSalesReconciliation,
} from "../../services/reports/stockInSalesReconciliation";
import { getStockInSalesReport } from "../../services/reports/stockInSalesReportService";
import { readCombinedInventorySnapshot } from "../../services/reports/readCombinedInventorySnapshot";
import { readOfflineSalesDetailPages } from "../../services/reports/readOfflineSalesDetailPages";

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

const reportQuerySchema = z.object({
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

export function registerStockInSalesSummaryRoutes(app: Express) {
  const reportPageAccess = requirePageAccess("page_sales_report");
  const stockOtwPageAccess = requirePageAccess("page_stock_otw");

  app.get(
    "/api/offline-reports/combined-inventory",
    requireAuth,
    requireNonPOS,
    stockOtwPageAccess,
    async (req, res) => {
      const companyId = req.session.currentCompanyId;
      const actorId = req.session.userId;
      if (!companyId || !actorId) return res.status(400).json({ message: "An active company session is required" });
      const parsed = idListSchema.safeParse(req.query.locationIds ?? req.query.locationId);
      if (!parsed.success) return res.status(400).json({ message: "Invalid location scope" });
      try {
        const locationIds = await resolveRequestLocationIds(req, parsed.data);
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(await readCombinedInventorySnapshot({ companyId, actorId, locationIds }));
      } catch (error: unknown) {
        if (locationAccessResponse(error, res)) return;
        logger.error("Combined inventory offline projection failed", {
          module: "reports",
          action: "combined-inventory-offline",
          companyId,
          error,
        });
        return res.status(500).json({ message: "Failed to load combined inventory" });
      }
    }
  );

  app.get("/api/reports/stock-in-sales", requireAuth, requireNonPOS, reportPageAccess, async (req, res) => {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });

    const parsed = reportQuerySchema.safeParse({
      startDate: firstQueryValue(req.query.startDate),
      endDate: firstQueryValue(req.query.endDate),
      grouping: firstQueryValue(req.query.grouping),
      profitFilter: firstQueryValue(req.query.profitFilter),
      locationIds: req.query.locationIds ?? req.query.locationId,
      stockGroupIds: req.query.stockGroupIds ?? req.query.stockGroupId,
      search: firstQueryValue(req.query.search),
    });
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: "Invalid stock in and sales report filters", errors: parsed.error.flatten() });
    }
    if (invalidRange(parsed.data.startDate, parsed.data.endDate)) {
      return res.status(400).json({ message: "Start date cannot be after end date" });
    }

    try {
      const locationIds = await resolveRequestLocationIds(req, parsed.data.locationIds);
      const reportFilters = {
        companyId,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        grouping: parsed.data.grouping,
        profitFilter: parsed.data.profitFilter,
        locationIds,
        stockGroupIds: parsed.data.stockGroupIds,
        search: parsed.data.search || undefined,
      };
      const [baseResult, outboundBreakdown] = await Promise.all([
        getStockInSalesReport(reportFilters),
        getStockInSalesOutboundBreakdown(reportFilters),
      ]);
      const outboundResult = applyOutboundBreakdown(baseResult, outboundBreakdown);
      const reconciliation = await getStockInSalesReconciliation(reportFilters, outboundResult);
      const result = attachStockInSalesReconciliation(outboundResult, reconciliation);

      res.setHeader("Cache-Control", "private, no-store");
      return res.json(result);
    } catch (error: unknown) {
      if (locationAccessResponse(error, res)) return;
      logger.error("Stock in and sales report error", {
        module: "reports",
        action: "stock-in-sales",
        companyId,
        error,
      });
      return res.status(500).json({ message: "Failed to generate stock in and sales report" });
    }
  });

  app.get("/api/reports/stock-in-sales/detail", requireAuth, requireNonPOS, reportPageAccess, async (req, res) => {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });

    const offlinePages = firstQueryValue(req.query.profile) === "offline-pages";
    const allowedOfflineKeys = new Set(["profile", "startDate", "endDate", "locationIds", "locationId", "stockGroupIds", "stockGroupId", "search", "limit"]);
    if (offlinePages && Object.keys(req.query).some((key) => !allowedOfflineKeys.has(key)))
      return res.status(400).json({ message: "Unsupported offline sales detail scope" });
    const parsed = detailQuerySchema.safeParse({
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
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: "Invalid stock in and sales detail filters", errors: parsed.error.flatten() });
    }
    if (invalidRange(parsed.data.startDate, parsed.data.endDate)) {
      return res.status(400).json({ message: "Start date cannot be after end date" });
    }

    try {
      const complete = completeHistoryRequested(req);
      const context = complete || offlinePages ? await requireErpFinancialReportAccess(req, res, "sales") : null;
      if ((complete || offlinePages) && !context) return;
      if (context && !(await requireErpFinancialReportAccess(req, res, "stock"))) return;
      const requested = parsed.data.locationIds;
      if (context && context.assignedLocationId !== null && requested.some(id => id !== context.assignedLocationId))
        return res.status(403).json({ message: "Stock-flow location is outside your assigned scope" });
      const locationIds = context ? await resolveStockInSalesLocationIds({
        companyId: context.companyId, userId: context.userId, role: context.role,
        currentLocationId: context.assignedLocationId,
        requestedLocationIds: context.assignedLocationId === null ? requested : [context.assignedLocationId],
      }) : await resolveRequestLocationIds(req, requested);
      const detailFilters = {
        companyId,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        locationIds,
        stockGroupIds: parsed.data.stockGroupIds,
        search: parsed.data.search || undefined,
      };
      if (offlinePages && context?.assignedLocationId != null &&
          (locationIds.length !== 1 || locationIds[0] !== context.assignedLocationId))
        return res.status(403).json({ message: "Stock-flow location is outside your assigned scope" });
      if (offlinePages) {
        if (![25, 50, 100].includes(parsed.data.limit)) return res.status(400).json({ message: "Unsupported offline page size" });
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(await readOfflineSalesDetailPages({
          ...detailFilters,
          pageSize: parsed.data.limit as 25 | 50 | 100,
        }));
      }
      const read = async () => {
      const [result, outboundBreakdown] = await Promise.all([
        getStockInSalesDetail({
          ...detailFilters,
          stockInPage: parsed.data.stockInPage,
          stockOutPage: parsed.data.stockOutPage,
          limit: parsed.data.limit,
          exportAll: parsed.data.exportAll,
          completeHistory: complete,
        }),
        getStockInSalesOutboundBreakdown({
          ...detailFilters,
          grouping: "daily",
          profitFilter: "all",
        }),
      ]);
      const costProfit = Number((result.summary.totalSales - result.summary.costOfSales).toFixed(2));
      const avgProfitPerBale =
        outboundBreakdown.summary.netSalesQty === 0
          ? 0
          : Number((costProfit / outboundBreakdown.summary.netSalesQty).toFixed(6));
      const enrichedResult = {
        ...result,
        summary: {
          ...result.summary,
          ...outboundBreakdown.summary,
          costProfit,
          avgProfitPerBale,
        },
      };
      return enrichedResult;
      };
      if (context) {
        if (context.assignedLocationId !== null && (locationIds.length !== 1 || locationIds[0] !== context.assignedLocationId))
          return res.status(403).json({ message: "Stock-flow location is outside your assigned scope" });
        return await serveCompleteHistory(req, res, context, detailFilters, async () => {
          const report = await withHistoryReadSnapshot(read);
          const { stockIn, stockOut, adjustments, ...metadata } = report;
          const sections = [stockIn, stockOut, adjustments];
          if (sections.some(section => section.truncated || section.rows.length !== section.total)) throw new Error("Incomplete stock-flow snapshot");
          assertHistoryCapacity(sections.reduce((total, section) => total + section.total, 0));
          return { items: [...stockIn.rows.map(row => ({ section: "stockIn", row })), ...stockOut.rows.map(row => ({ section: "stockOut", row })), ...adjustments.rows.map(row => ({ section: "adjustments", row }))], metadata: { ...metadata, counts: { stockIn: stockIn.total, stockOut: stockOut.total, adjustments: adjustments.total } } };
        });
      }
      res.setHeader("Cache-Control", "private, no-store");
      return res.json(await read());
    } catch (error: unknown) {
      if (sendHistoryCapacityError(res, error) || locationAccessResponse(error, res)) return;
      logger.error("Stock in and sales detail error", {
        module: "reports",
        action: "stock-in-sales-detail",
        companyId,
        error,
      });
      return res.status(500).json({ message: "Failed to load stock in and sales details" });
    }
  });
  return { reportPageAccess };
}
