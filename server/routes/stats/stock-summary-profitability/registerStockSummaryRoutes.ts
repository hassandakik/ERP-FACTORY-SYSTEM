import type { Express, Request, Response } from "express";
import { requireAuth, requireNonPOS } from "../../../auth";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { requirePageAccess } from "../../../lib/permissionMiddleware";
import { replyToPermissionContextError } from "../../../lib/permissionContextReply";
import { buildReport } from "../../../services/reports/stock-summary-profitability/buildReport";
import { readCompanyOutcomes } from "../../../services/reports/stock-summary-profitability/readReport";
import {
  chooseScope,
  readableCompanies,
  reportOptions,
} from "../../../services/reports/stock-summary-profitability/reportAccess";
import { parseStockSummaryFilters, type StockSummaryFilters } from "./stockSummaryFilters";

const BASE = "/api/reports/stock-summary-profitability";

/** The rights are checked for every request and every company, then all figures come from one snapshot. */
async function loadOutcomes(req: Request, filters: StockSummaryFilters) {
  const { startDate, endDate } = filters;
  const scope = chooseScope(await readableCompanies(req), filters);
  return readCompanyOutcomes(scope.map((company) => ({ ...company, startDate, endDate })));
}

function answer(action: string, load: (req: Request) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return sendNoCompanySelected(res);
    res.setHeader("Cache-Control", "private, no-store");
    try {
      return res.json(await load(req));
    } catch (error: unknown) {
      if (replyToPermissionContextError(res, error)) return;
      logger.error("Stock summary report error", { module: "reports", action, companyId, error });
      return sendHttpError(res, error, { message: "Failed to load the stock summary report" });
    }
  };
}

export function registerStockSummaryRoutes(app: Express) {
  const reportPageAccess = requirePageAccess("page_sales_report");

  app.get(
    `${BASE}/options`,
    requireAuth,
    requireNonPOS,
    reportPageAccess,
    answer("stock-summary-options", async (req) => reportOptions(await readableCompanies(req)))
  );

  app.get(
    BASE,
    requireAuth,
    requireNonPOS,
    reportPageAccess,
    answer("stock-summary", async (req) => {
      const filters = parseStockSummaryFilters(req.query);
      return buildReport(
        {
          startDate: filters.startDate,
          endDate: filters.endDate,
          generatedAt: new Date().toISOString(),
          filter: { groups: filters.groups, search: filters.search },
        },
        await loadOutcomes(req, filters)
      );
    })
  );
}
