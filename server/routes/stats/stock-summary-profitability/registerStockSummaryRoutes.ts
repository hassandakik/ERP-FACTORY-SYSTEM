import type { Express, Request, Response } from "express";
import { requireAuth, requireNonPOS } from "../../../auth";
import { HttpError, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { requirePageAccess } from "../../../lib/permissionMiddleware";
import { replyToPermissionContextError } from "../../../lib/permissionContextReply";
import {
  buildReport,
  profitExcludedCompanies,
} from "../../../services/reports/stock-summary-profitability/buildReport";
import { readCompanyOutcomes } from "../../../services/reports/stock-summary-profitability/readReport";
import { readLineReferences } from "../../../services/reports/stock-summary-profitability/readLineReferences";
import { buildReportDetail } from "../../../services/reports/stock-summary-profitability/reportDetail";
import {
  chooseScope,
  readableCompanies,
  reportOptions,
} from "../../../services/reports/stock-summary-profitability/reportAccess";
import { parseDetailRequest, parseStockSummaryFilters, type StockSummaryFilters } from "./stockSummaryFilters";

const BASE = "/api/reports/stock-summary-profitability";

/** The rights are checked for every request and every company, then all figures come from one snapshot. */
async function loadOutcomes(req: Request, filters: StockSummaryFilters) {
  const { startDate, endDate } = filters;
  const scope = chooseScope(await readableCompanies(req), filters);
  return readCompanyOutcomes(scope.map((company) => ({ ...company, startDate, endDate })));
}

/** An item, company or location row needs only its own company; the others are not read again. */
async function loadDetail(req: Request) {
  const filters = parseStockSummaryFilters(req.query);
  const detail = parseDetailRequest(req.query);
  const { startDate, endDate, groups, search } = filters;
  const access = await readableCompanies(req);
  const scope = chooseScope(access, filters);
  const { row } = detail;
  const only = "companyId" in row ? scope.filter((company) => company.companyId === row.companyId) : scope;
  if (!only.length) throw new HttpError(404, "This row is not in the report.", "STOCK_REPORT_ROW_NOT_FOUND");
  const chosen = new Set(scope.map((company) => company.companyId));
  const profitExcluded = profitExcludedCompanies(access.companies.filter((company) => chosen.has(company.companyId)));
  const outcomes = await readCompanyOutcomes(only.map((company) => ({ ...company, startDate, endDate })));
  return buildReportDetail({ ...detail, profitExcluded, filter: { groups, search } }, outcomes, readLineReferences);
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

  app.get(`${BASE}/detail`, requireAuth, requireNonPOS, reportPageAccess, answer("stock-summary-detail", loadDetail));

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
