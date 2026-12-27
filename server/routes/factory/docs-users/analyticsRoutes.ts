/**
 * factoryDocsUsersRoutes: FactoryAnalytics endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";

import { requireAuth } from "../../../auth";

import { registerSalesAnalyticsRoutes } from "./registerSalesAnalyticsRoutes";
import { registerCustomerOrdersAnalyticsRoute } from "./registerCustomerOrdersAnalyticsRoute";
import { registerCustomerOrderItemsAnalyticsRoute } from "./registerCustomerOrderItemsAnalyticsRoute";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { loadStockAnalyticsSummary } from "../../../services/factory/docs-users/loadStockAnalyticsSummary";

export function registerFactoryAnalyticsRoutes(app: Express) {
  registerSalesAnalyticsRoutes(app);
  registerCustomerOrdersAnalyticsRoute(app);
  registerCustomerOrderItemsAnalyticsRoute(app);
  registerStockSummaryAnalyticsRoute(app);
}

function registerStockSummaryAnalyticsRoute(app: Express) {
  // ── Factory Analytics: Stock Summary (opening + closing stock) ───────────
  app.get("/api/factory/analytics/stock-summary", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      // Opening stock = total raw material received (cost basis)
      res.json(await loadStockAnalyticsSummary(companyId));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
