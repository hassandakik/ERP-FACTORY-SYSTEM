import type { Express, Request, Response } from "express";
import { requireAuth } from "../../auth";
import { storage } from "../../storage";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { isGlobalLedgerCompanyType } from "@shared/globalLedgerPolicy";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { resolveCanonicalContext } from "../../security/access/companyScopeStageHelpers";
import { ActiveCompanyPermissionContextError } from "../../services/security/activeCompanyPermissionContext";
import { loadErpReportHiddenFields } from "../../services/security/filterReportReadAccess";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../../services/security/databaseScopeRuntimeContext";
import { runWithCompanyRequestRuntimeContext } from "../../services/security/companyRequestRuntimeContext";
import { serveAccountListForCompany } from "./all";
import { readAgentLedgerTransactions } from "./accountTransactionRoutes";
import { readAgentSupplierTransactions } from "./historicalSupplierReferenceRoutes";
import { readAgentAssetTransactions, readAgentBankTransactions, readAgentEmployeeTransactions } from "./accountTransactionRoutesHandlers";
import { handleGetAccountsCustomerIdTransactions } from "./accountTransactionRoutesCustomer";

const statementHandlers = new Map<string, (req: Request, res: Response) => Promise<unknown>>([
  ["ledger", readAgentLedgerTransactions],
  ["supplier", readAgentSupplierTransactions],
  ["bank", readAgentBankTransactions],
  ["fixed-asset", readAgentAssetTransactions],
  ["employee", readAgentEmployeeTransactions],
  ["customer", handleGetAccountsCustomerIdTransactions],
]);

function positiveId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

async function allowed(req: Request): Promise<boolean> {
  const context = await resolveCanonicalContext(req, false);
  req._activeCompanyPermissionContext = context;
  if (context.assignedLocationId !== null || context.posViewOnly || hasRolePermission(context.role, "pos.terminal")) return false;
  const hidden = hasRolePermission(context.role, "system.admin") ? [] : await loadErpReportHiddenFields(context.userId);
  return !hidden.includes("accounts_balances") && !hidden.includes("voucher_amounts") &&
    await hasCompanyFeaturePermissions(req, ["mod_accounting", "fld_account_balances"]);
}

/** Only after canonical membership is proven, derive a request-local source
 * company. Never mutate the real session or loosen the target database scope. */
async function withSource<T>(
  req: Request, targetId: number, accessible: ReadonlySet<number>,
  query: Request["query"], run: (scoped: Request) => Promise<T>,
): Promise<T | null> {
  if (!accessible.has(targetId)) return null;
  const scoped = Object.create(req) as Request;
  Object.defineProperties(scoped, {
    session: { value: { ...req.session, currentCompanyId: targetId, factoryCompanyId: undefined } },
    query: { value: query },
    _activeCompanyPermissionContext: { value: undefined, writable: true },
  });
  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(targetId), async () => {
    const company = await storage.getCompanyById(targetId);
    if (!company?.active || !isGlobalLedgerCompanyType(company.companyType)) return null;
    try {
      if (!(await allowed(scoped))) return null;
    } catch (error) {
      if (error instanceof ActiveCompanyPermissionContextError) return null;
      throw error;
    }
    const context = scoped._activeCompanyPermissionContext!;
    scoped.session.currentRole = context.role;
    return runWithCompanyRequestRuntimeContext({
      userId: context.userId, companyId: targetId, authorizedCompanyIds: [],
      role: context.role, developerBypass: context.developerBypass, method: req.method, path: req.path,
    }, () => run(scoped));
  });
}

async function accessibleFromActive(req: Request): Promise<Set<number> | null> {
  const context = await resolveCanonicalContext(req, false);
  const company = await storage.getCompanyById(context.companyId);
  if (!company?.active || !isGlobalLedgerCompanyType(company.companyType) || !(await allowed(req))) return null;
  const accessible = await getAccessibleCompanyIds(context.userId);
  return accessible.has(context.companyId) ? accessible : null;
}

function deny(res: Response) {
  return res.status(403).json({ message: "Global Ledger is not available for this company or your permissions." });
}

function fail(res: Response, error: unknown) {
  if (error instanceof ActiveCompanyPermissionContextError) return deny(res);
  return res.status(500).json({ message: "Unable to load Global Ledger. Please try again." });
}

export function registerGlobalLedgerRoutes(app: Express) {
  app.get("/api/global-ledger/companies", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const accessible = await accessibleFromActive(req);
      if (!accessible) return deny(res);
      const companies: { id: number; name: string }[] = [];
      for (const id of accessible) {
        const company = await withSource(req, id, accessible, {}, async () => storage.getCompanyById(id));
        if (company) companies.push({ id: company.id, name: company.name });
      }
      companies.sort((a, b) => a.name.localeCompare(b.name));
      return res.json({ userId: req.session.userId, companies });
    } catch (error) { return fail(res, error); }
  });

  app.get("/api/global-ledger/:targetId/accounts", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const targetId = positiveId(req.params.targetId);
      if (!targetId) return res.status(400).json({ message: "Invalid company." });
      const accessible = await accessibleFromActive(req);
      if (!accessible) return deny(res);
      const result = await withSource(req, targetId, accessible, { balanceBasis: "book" },
        async (scoped) => { await serveAccountListForCompany(scoped, res, targetId); return true; });
      if (result === null) return deny(res);
    } catch (error) { if (!res.headersSent) return fail(res, error); }
  });

  app.get("/api/global-ledger/:targetId/:type/:id/transactions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const targetId = positiveId(req.params.targetId);
      const handler = statementHandlers.get(req.params.type);
      if (!targetId || !positiveId(req.params.id) || !handler) return res.status(400).json({ message: "Invalid account." });
      const allowedKeys = new Set(["startDate", "endDate", "history", "historyCompanyId", "historyLimit", "historyOffset", "historyToken"]);
      if (Object.keys(req.query).some(key => !allowedKeys.has(key)) ||
          req.query.history !== "complete" || req.query.historyCompanyId !== String(targetId)) {
        return res.status(400).json({ message: "A complete source-company statement is required." });
      }
      const accessible = await accessibleFromActive(req);
      if (!accessible) return deny(res);
      const result = await withSource(req, targetId, accessible, req.query,
        async (scoped) => { await handler(scoped, res); return true; });
      if (result === null) return deny(res);
    } catch (error) { if (!res.headersSent) return fail(res, error); }
  });
}
