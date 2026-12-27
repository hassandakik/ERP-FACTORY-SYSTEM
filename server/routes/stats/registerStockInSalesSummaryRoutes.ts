import { loadRead } from "./loadRead";
// Extracted from ./stockInSalesReportRoutes.ts
import type { Express } from "express";
import { requireAuth, requireNonPOS } from "../../auth";
import { logger } from "../../lib/logger";
import { requirePageAccess } from "../../lib/permissionMiddleware";
import {
  completeHistoryRequested,
  serveCompleteHistory,
  sendHistoryCapacityError,
  assertHistoryCapacity,
} from "../../lib/completeHistorySnapshot";
import { withHistoryReadSnapshot } from "../../lib/withHistoryReadSnapshot";
import { requireErpFinancialReportAccess } from "../../services/security/filterReportReadAccess";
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
import {
  idListSchema,
  reportQuerySchema,
  firstQueryValue,
  invalidRange,
  locationAccessResponse,
  resolveRequestLocationIds,
  needsCompleteContext,
  buildParsed,
  unsupportedOfflineScope,
  requestedOutsideAssignedScope,
  outsideAssignedScope,
  offlinePageSizeSupported,
  resolveDetailLocationIds,
} from "./stockInSalesFilters";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { sendHttpError } from "../../lib/httpHandlers";
export {
  isoDateSchema,
  idListSchema,
  detailQuerySchema,
  firstQueryValue,
  invalidRange,
  locationAccessResponse,
  resolveRequestLocationIds,
} from "./stockInSalesFilters";

export function registerStockInSalesSummaryRoutes(app: Express) {
  const reportPageAccess = requirePageAccess("page_sales_report");
  const stockOtwPageAccess = requirePageAccess("page_stock_otw");

  registerCombinedInventorySnapshotRoute(app, stockOtwPageAccess);

  app.get("/api/reports/stock-in-sales", requireAuth, requireNonPOS, reportPageAccess, async (req, res) => {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return sendNoCompanySelected(res);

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
      return sendHttpError(res, error, { message: "Failed to generate stock in and sales report" });
    }
  });

  registerStockInSalesDetailRoute(app, reportPageAccess);
  return { reportPageAccess };
}

function registerCombinedInventorySnapshotRoute(
  app: Express,
  stockOtwPageAccess: ReturnType<typeof requirePageAccess>
) {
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
        return sendHttpError(res, error, { message: "Failed to load combined inventory" });
      }
    }
  );
}

function registerStockInSalesDetailRoute(app: Express, reportPageAccess: ReturnType<typeof requirePageAccess>) {
  app.get("/api/reports/stock-in-sales/detail", requireAuth, requireNonPOS, reportPageAccess, async (req, res) => {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return sendNoCompanySelected(res);

    const filters = parseDetailFilters(req, res);
    if (!filters) return;
    const { parsed, offlinePages } = filters;
    try {
      const complete = completeHistoryRequested(req);
      const requiresCompleteContext = complete || offlinePages;
      const context = requiresCompleteContext ? await requireErpFinancialReportAccess(req, res, "sales") : null;
      if (needsCompleteContext(requiresCompleteContext, context)) return;
      if (context && !(await requireErpFinancialReportAccess(req, res, "stock"))) return;
      const requested = parsed.data.locationIds;
      if (context && requestedOutsideAssignedScope(context.assignedLocationId, requested))
        return res.status(403).json({ message: "Stock-flow location is outside your assigned scope" });
      const locationIds = await resolveDetailLocationIds(req, context, requested);
      const { detailFilters, read } = loadRead(companyId, parsed, locationIds, complete);
      if (outsideAssignedScope(context?.assignedLocationId, locationIds))
        return res.status(403).json({ message: "Stock-flow location is outside your assigned scope" });
      if (offlinePages) {
        if (!offlinePageSizeSupported(parsed.data.limit))
          return res.status(400).json({ message: "Unsupported offline page size" });
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(
          await readOfflineSalesDetailPages({
            ...detailFilters,
            pageSize: parsed.data.limit as 25 | 50 | 100,
          })
        );
      }
      if (context) {
        return await serveCompleteHistory(req, res, context, detailFilters, async () => {
          const report = await withHistoryReadSnapshot(read);
          const { stockIn, stockOut, adjustments, ...metadata } = report;
          const sections = [stockIn, stockOut, adjustments];
          if (sections.some((section) => section.truncated || section.rows.length !== section.total))
            throw new Error("Incomplete stock-flow snapshot");
          assertHistoryCapacity(sections.reduce((total, section) => total + section.total, 0));
          return {
            items: [
              ...stockIn.rows.map((row) => ({ section: "stockIn", row })),
              ...stockOut.rows.map((row) => ({ section: "stockOut", row })),
              ...adjustments.rows.map((row) => ({ section: "adjustments", row })),
            ],
            metadata: {
              ...metadata,
              counts: { stockIn: stockIn.total, stockOut: stockOut.total, adjustments: adjustments.total },
            },
          };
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
      return sendHttpError(res, error, { message: "Failed to load stock in and sales details" });
    }
  });
}

function parseDetailFilters(req: import("express").Request, res: import("express").Response) {
  const offlinePages = firstQueryValue(req.query.profile) === "offline-pages";
  if (offlinePages && unsupportedOfflineScope(req.query)) {
    res.status(400).json({ message: "Unsupported offline sales detail scope" });
    return null;
  }
  const parsed = buildParsed(req, offlinePages);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid stock in and sales detail filters", errors: parsed.error.flatten() });
    return null;
  }
  if (invalidRange(parsed.data.startDate, parsed.data.endDate)) {
    res.status(400).json({ message: "Start date cannot be after end date" });
    return null;
  }

  return { parsed, offlinePages };
}
