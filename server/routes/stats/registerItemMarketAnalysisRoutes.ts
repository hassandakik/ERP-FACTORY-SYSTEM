import { registerMhdAccount } from "./mhdAccount";
// Extracted from ./itemMarketAnalysisRoutes.ts to keep that module under the source-size cap.
import { readMhdMatches } from "../../services/stats/readMhdMatches";
import type { Express, Request } from "express";
import { requireAuth, requireNonPOS } from "../../auth";
import { logger } from "../../lib/logger";
import {
  assertCompaniesAccess,
  CompanyAccessError,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";
import { StockInSalesLocationAccessError } from "../../services/reports/stockInSalesLocationAccess";
import {
  first,
  marginPct,
  parseCompanyIds,
  parseStockGroupNames,
  querySchema,
} from "./itemMarketAnalysisRoutesParseStockGroupNames";
import { registerItemSalePriceRoutes } from "./registerItemSalePriceRoutes";
import { analyzeItemMarketCompanies, type ItemMarketAnalysisContext } from "./itemMarketAnalysisCompanySections";
import {
  selectItemMarketCompanies,
  summarizeItemMarketSections,
} from "../../services/stats/itemMarketAnalysisCompanySections";
import { sendHttpError } from "../../lib/httpHandlers";

/** Item market filters from the query string, or the 400 body for invalid filters. */
function parseItemMarketAnalysisQuery(query: Request["query"]) {
  const parsed = querySchema.safeParse({
    projection: query.projection,
    startDate: first(query.startDate),
    endDate: first(query.endDate),
    search: first(query.search),
    stockGroupId: first(query.stockGroupId),
    stockGroupName: first(query.stockGroupName),
    stockGroupNames: first(query.stockGroupNames),
    companyIds: first(query.companyIds),
  });
  if (!parsed.success) {
    return { error: { message: "Invalid item market analysis filters", errors: parsed.error.flatten() } };
  }
  if (parsed.data.startDate && parsed.data.endDate && parsed.data.startDate > parsed.data.endDate) {
    return { error: { message: "Start date cannot be after end date" } };
  }
  return { data: parsed.data };
}

export function registerItemMarketAnalysisRoutes(app: Express) {
  registerMhdAccount(app);
  const { reportPageAccess } = registerItemSalePriceRoutes(app);

  app.get("/api/reports/item-market-analysis", requireAuth, requireNonPOS, reportPageAccess, async (req, res) => {
    const activeCompanyId = req.session.currentCompanyId;
    const userId = req.session.userId;
    const activeRole = req.session.currentRole;
    if (!activeCompanyId || !userId || !activeRole) {
      return res.status(400).json({ message: "An active company session is required" });
    }

    const parsed = parseItemMarketAnalysisQuery(req.query);
    if ("error" in parsed) {
      return res.status(400).json(parsed.error);
    }
    const filters = parsed.data;

    try {
      const companyIds = parseCompanyIds(filters.companyIds, activeCompanyId);
      const stockGroupNames = parseStockGroupNames(filters.stockGroupNames ?? filters.stockGroupName);
      const scopeIds = filters.projection === "mhd" ? [...new Set([activeCompanyId, ...companyIds])] : companyIds;
      await assertCompaniesAccess(userId, scopeIds);

      const selection = await selectItemMarketCompanies(scopeIds);
      if ("status" in selection) {
        return res.status(selection.status).json({ message: selection.message });
      }
      const { selectedCompanies } = selection;

      const context: ItemMarketAnalysisContext = {
        activeCompanyId,
        userId,
        activeRole,
        session: req.session,
        filters,
        companyIds,
        stockGroupNames,
      };
      if (filters.projection === "mhd") {
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(await readMhdMatches(context, selectedCompanies));
      }
      const { sections, stockGroups } = await analyzeItemMarketCompanies(context, selectedCompanies);

      const { rows, totals, companySummaries, salesReportTotals, itemCount } = summarizeItemMarketSections(sections);

      res.setHeader("Cache-Control", "private, no-store");
      return res.json({
        salesReportTotals,
        generatedAt: new Date().toISOString(),
        rows,
        stockGroups,
        companySummaries,
        summary: {
          itemCount,
          ...totals,
          marginPct: marginPct(totals.profit, totals.revenue),
        },
      });
    } catch (error: unknown) {
      if (error instanceof CompanyAccessError) {
        return sendCompanyAccessError(res, error);
      }
      if (error instanceof StockInSalesLocationAccessError) {
        return res.status(error.statusCode).json({ message: error.message });
      }
      logger.error("Item market analysis error", {
        module: "reports",
        action: "item-market-analysis",
        companyId: activeCompanyId,
        error,
      });
      return sendHttpError(res, error, { message: "Failed to generate item market analysis" });
    }
  });
}
