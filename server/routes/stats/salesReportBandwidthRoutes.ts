import type { Express, Request } from "express";
import { requireAuth, requireNonPOS } from "../../auth";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";
import { requireErpFinancialReportAccess } from "../../services/security/filterReportReadAccess";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import {
  buildSalesSummary,
  type Grouping,
  type ProfitFilter,
  type SummaryParams,
  type SummaryGroup,
} from "./salesReportBandwidthRoutesHelpers";
import { apiError } from "@shared/i18n/serverMessages";
import {
  hasExactSummaryScope,
  getAccessibleCompanies,
  filterCompaniesByCodes,
  registerSalesComparisonRoute,
} from "./salesComparisonRows";

function parseIdList(value: unknown): number[] {
  if (typeof value !== "string" || !value.trim()) return [];
  return value
    .split(",")
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((id) => Number.isFinite(id) && id > 0);
}

function parseStringArray(value: unknown): string[] {
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
  } catch {
    // Backward-compatible fallback for callers that send comma-separated names.
  }
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseGrouping(value: unknown): Grouping {
  return value === "monthly" || value === "yearly" ? value : "daily";
}

function parseProfitFilter(value: unknown): ProfitFilter {
  return value === "positive" || value === "negative" ? value : "all";
}

function readSummaryParams(req: Request): SummaryParams {
  return {
    startDate: typeof req.query.startDate === "string" && req.query.startDate ? req.query.startDate : undefined,
    endDate: typeof req.query.endDate === "string" && req.query.endDate ? req.query.endDate : undefined,
    grouping: parseGrouping(req.query.grouping),
    mergeView: req.query.mergeView === "true" || req.query.mergeView === "1",
    profitFilter: parseProfitFilter(req.query.profitFilter),
    search: typeof req.query.search === "string" ? req.query.search.trim() : "",
    locationIds: parseIdList(req.query.locationIds),
    stockGroupIds: parseIdList(req.query.stockGroupIds),
    stockGroupNames: parseStringArray(req.query.stockGroupNames),
  };
}

function buildSummaryTotals(groups: SummaryGroup[]) {
  return groups.reduce(
    (totals, group) => {
      totals.itemCount += group.itemCount;
      totals.totalQty += group.totalQty;
      totals.totalSales += group.totalSales;
      totals.totalCost += group.totalCost;
      totals.totalConfiguredCost += group.totalConfiguredCost;
      totals.costProfit += group.costProfit;
      totals.configuredProfit += group.configuredProfit;
      return totals;
    },
    {
      itemCount: 0,
      totalQty: 0,
      totalSales: 0,
      totalCost: 0,
      totalConfiguredCost: 0,
      costProfit: 0,
      configuredProfit: 0,
    }
  );
}

export function registerSalesReportBandwidthRoutes(app: Express): void {
  app.get(
    "/api/offline-reports/sales-summary",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_analytics"),
    requirePageAccess("page_sales_report"),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (!hasExactSummaryScope(req))
          return res.status(400).json({ message: "Exact startDate and endDate are required" });
        const access = await requireErpFinancialReportAccess(req, res, "sales");
        if (!access) return;
        const params = readSummaryParams(req);
        if (access.assignedLocationId !== null) {
          if (params.locationIds.some((id) => id !== access.assignedLocationId))
            return res.status(403).json({ message: "Location is outside your report scope" });
          params.locationIds = [access.assignedLocationId];
        }
        const groups = await buildSalesSummary([companyId], params);
        if (groups.length > 10_000)
          return res.status(413).json({ message: "Selected report is too large for offline preparation" });
        res.setHeader("Cache-Control", "private, no-store");
        return res.json({
          basisVersion: "sales-summary-exact-v1",
          companyId,
          capturedAt: new Date().toISOString(),
          complete: true,
          scope: params,
          groups,
          totals: buildSummaryTotals(groups),
        });
      } catch (error: unknown) {
        logger.error("Offline sales summary error:", { error });
        return res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get("/api/sales-report/summary", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const access = await requireErpFinancialReportAccess(req, res, "sales");
      if (!access) return;
      const params = readSummaryParams(req);
      if (access.assignedLocationId !== null) {
        if (params.locationIds.some((id) => id !== access.assignedLocationId))
          return res.status(403).json({ message: "Location is outside your report scope" });
        params.locationIds = [access.assignedLocationId];
      }
      const groups = await buildSalesSummary([companyId], params);
      return res.json({ groups, totals: buildSummaryTotals(groups), companies: [] });
    } catch (error: unknown) {
      logger.error("Sales report summary error:", { error });
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/dashboard/sales-report-all/summary", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json(apiError("NOT_AUTHENTICATED"));
      if (!(await requireErpFinancialReportAccess(req, res, "sales", true))) return;
      const accessibleCompanies = await getAccessibleCompanies(req);
      const selectedCompanies = filterCompaniesByCodes(accessibleCompanies, req.query.companyFilter);
      // The pooled database connection defaults to the active company under FORCE RLS.
      // Explicitly scope this aggregate read to the membership-verified companies so
      // selecting a different company never silently returns an empty sales report.
      const authorizedIds = accessibleCompanies.map((company) => company.id);
      const activeCompanyId = Number(req.session.currentCompanyId);
      const primaryCompanyId = authorizedIds.includes(activeCompanyId) ? activeCompanyId : authorizedIds[0];
      const groups = primaryCompanyId
        ? await runWithDatabaseScopeRuntimeContext(
            createTenantDatabaseScope(primaryCompanyId, authorizedIds, "authorized-companies"),
            () =>
              buildSalesSummary(
                selectedCompanies.map((company) => company.id),
                readSummaryParams(req)
              )
          )
        : [];
      return res.json({
        groups,
        totals: buildSummaryTotals(groups),
        companies: accessibleCompanies.map(({ code, name }) => ({ code, name })),
      });
    } catch (error: unknown) {
      logger.error("All-company sales report summary error:", { error });
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  registerSalesComparisonRoute(app);
}
