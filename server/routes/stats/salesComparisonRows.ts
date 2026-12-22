// Extracted from ./salesReportBandwidthRoutes.ts
import { defined } from "@shared/defined";
import type { Express, Request } from "express";
import { requireAuth, requireNonPOS } from "../../auth";
import { buildComparisonRows, exactSalesComparison } from "../../services/reports/salesComparisonRows";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";
import {
  authorizedWholeCompanyAnalyticsIds,
  requireErpFinancialReportAccess,
} from "../../services/security/filterReportReadAccess";
import { storage } from "../../storage";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { type CompanyOption } from "./salesReportBandwidthRoutesHelpers";
import { apiError } from "@shared/i18n/serverMessages";

const SALES_COMPARISON_OFFLINE_BASIS = "sales-comparison-exact-v1";
const EXACT_SUMMARY_KEYS = new Set([
  "startDate",
  "endDate",
  "grouping",
  "mergeView",
  "profitFilter",
  "search",
  "locationIds",
  "stockGroupIds",
]);
function validExactDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
export function hasExactSummaryScope(req: Request): boolean {
  const query = req.query;
  if (Object.keys(query).some((key) => !EXACT_SUMMARY_KEYS.has(key))) return false;
  if (Object.values(query).some(Array.isArray)) return false;
  if (!validExactDate(query.startDate) || !validExactDate(query.endDate) || query.startDate > query.endDate)
    return false;
  return validSummaryFilters(query);
}

export async function getAccessibleCompanies(req: Request): Promise<CompanyOption[]> {
  const accessibleIds = await authorizedWholeCompanyAnalyticsIds(req, true);
  if (accessibleIds.length === 0) return [];
  const accessibleSet = new Set(accessibleIds);
  const companies = await storage.getAllCompanies();
  return companies
    .filter((company) => accessibleSet.has(company.id))
    .map((company) => ({ id: company.id, code: company.code, name: company.name }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

export function filterCompaniesByCodes(companies: CompanyOption[], value: unknown): CompanyOption[] {
  if (typeof value !== "string" || !value.trim()) return companies;
  const codes = new Set(
    value
      .split(",")
      .map((code) => code.trim())
      .filter(Boolean)
  );
  return companies.filter((company) => codes.has(company.code));
}

function exactComparisonCodes(value: unknown): string[] | null {
  if (typeof value !== "string") return null;
  const raw = value
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);
  const canonical = [...new Set(raw)].sort((a, b) => a.localeCompare(b));
  return canonical.length >= 2 && canonical.length === raw.length ? canonical : null;
}

function exactComparisonDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) ? null : value;
}

const EXACT_COMPARISON_SCOPE_INVALID = "Exact comparison requires two or more unique companies and valid dates";

export function registerSalesComparisonRoute(app: Express) {
  app.get(
    "/api/dashboard/sales-report-comparison",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_analytics"),
    requirePageAccess("page_sales_report"),
    async (req, res) => {
      try {
        const userId = req.session.userId;
        if (!userId) return res.status(401).json(apiError("NOT_AUTHENTICATED"));
        if (!(await requireErpFinancialReportAccess(req, res, "sales", true))) return;
        const accessibleCompanies = await getAccessibleCompanies(req);
        if (req.query.offlineScope === "exact-v1") {
          return await sendExactComparison(req, res, accessibleCompanies);
        }
        const selectedCompanies = filterCompaniesByCodes(accessibleCompanies, req.query.companyFilter);
        const authorizedIds = accessibleCompanies.map((company) => company.id);
        const activeCompanyId = Number(req.session.currentCompanyId);
        const primaryCompanyId = authorizedIds.includes(activeCompanyId) ? activeCompanyId : authorizedIds[0];
        const rows = primaryCompanyId
          ? await runWithDatabaseScopeRuntimeContext(
              createTenantDatabaseScope(primaryCompanyId, authorizedIds, "authorized-companies"),
              () => buildComparisonRows(selectedCompanies, req.query)
            )
          : [];
        return res.json(rows);
      } catch (error: unknown) {
        logger.error("Sales report comparison summary error:", { error });
        return res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}

function validSummaryFilters(query: Request["query"]) {
  if (query.grouping !== undefined && !["daily", "monthly", "yearly"].includes(String(query.grouping))) return false;
  if (query.mergeView !== undefined && !["true", "false"].includes(String(query.mergeView))) return false;
  if (query.profitFilter !== undefined && !["all", "positive", "negative"].includes(String(query.profitFilter)))
    return false;
  return true;
}

async function sendExactComparison(
  req: Request,
  res: import("express").Response,
  accessibleCompanies: Awaited<ReturnType<typeof getAccessibleCompanies>>
) {
  const codes = exactComparisonCodes(req.query.companyFilter);
  const startDate = exactComparisonDate(req.query.startDate);
  const endDate = exactComparisonDate(req.query.endDate);
  if (!codes || !startDate || !endDate || startDate > endDate)
    return res.status(400).json({ message: EXACT_COMPARISON_SCOPE_INVALID });
  const accessibleByCode = new Map(accessibleCompanies.map((company) => [company.code, company]));
  if (codes.some((code) => !accessibleByCode.has(code)))
    return res.status(403).json({ message: "Every selected comparison company must be authorized" });
  const selected = codes.map((code) => defined(accessibleByCode.get(code), `comparison company ${code}`));
  const authorizedIds = accessibleCompanies.map((company) => company.id);
  const activeCompanyId = Number(req.session.currentCompanyId);
  if (!authorizedIds.includes(activeCompanyId))
    return res.status(403).json({ message: "Active company is unavailable" });
  const rows = await exactSalesComparison(selected, activeCompanyId, authorizedIds, req.query);
  return res.json({
    basisVersion: SALES_COMPARISON_OFFLINE_BASIS,
    companyIds: selected.map((company) => company.id).sort((a, b) => a - b),
    companyCodes: codes,
    companies: selected.map(({ id, code, name }) => ({ id, code, name })),
    startDate,
    endDate,
    capturedAt: new Date().toISOString(),
    complete: true,
    rows,
  });
}
