import type { Request, Response } from "express";
import type { Company, UserCompanyRole } from "@shared/schema";
import { storage } from "../../storage";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { isGlobalLedgerCompanyType } from "@shared/globalLedgerPolicy";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { resolveCanonicalContext } from "../../security/access/companyScopeStageHelpers";
import {
  ActiveCompanyPermissionContextError,
  permissionContextFromRoleRows,
} from "../../services/security/activeCompanyPermissionContext";
import { loadErpReportHiddenFields } from "../../services/security/filterReportReadAccess";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { runWithCompanyRequestRuntimeContext } from "../../services/security/companyRequestRuntimeContext";
import { defined } from "@shared/defined";

// Access checks shared by the Global Ledger routes: canonical membership of the
// active company, and request-local source-company scoping for each target.

export function positiveId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

export function canManagePins(req: Request): boolean {
  const role = req._activeCompanyPermissionContext?.role;
  return (
    !!role &&
    !hasRolePermission(role, "pos.terminal") &&
    !hasRolePermission(role, "restricted.view_only") &&
    !hasRolePermission(role, "restricted.create_only")
  );
}

/** What a list over several source companies reads once for all of them. Each
 * company is still judged on its own role, fields and feature permissions. */
export interface SourceFacts {
  userId: string;
  accessible: ReadonlySet<number>;
  companies: ReadonlyMap<number, Company>;
  roleRows: readonly UserCompanyRole[];
  hiddenFields: () => Promise<string[]>;
}

export async function loadSourceFacts(req: Request, accessible: ReadonlySet<number>): Promise<SourceFacts> {
  const { userId } = await resolveCanonicalContext(req, false);
  const companies = await storage.getAllCompanies();
  const roleRows = await storage.getUserCompaniesWithRoles(userId);
  let hidden: Promise<string[]> | undefined;
  return {
    userId,
    accessible,
    companies: new Map(companies.map((company) => [company.id, company])),
    roleRows,
    hiddenFields: () => (hidden ??= loadErpReportHiddenFields(userId)),
  };
}

export async function allowed(req: Request, facts?: SourceFacts): Promise<boolean> {
  const context = await resolveCanonicalContext(req, false);
  req._activeCompanyPermissionContext = context;
  if (context.assignedLocationId !== null || context.posViewOnly || hasRolePermission(context.role, "pos.terminal"))
    return false;
  const readHidden = facts?.hiddenFields ?? (() => loadErpReportHiddenFields(context.userId));
  const hidden = hasRolePermission(context.role, "system.admin") ? [] : await readHidden();
  return (
    !hidden.includes("accounts_balances") &&
    !hidden.includes("voucher_amounts") &&
    (await hasCompanyFeaturePermissions(req, ["mod_accounting", "fld_account_balances"]))
  );
}

interface SourceTarget {
  targetId: number;
  accessible: ReadonlySet<number>;
  query: Request["query"];
  facts?: SourceFacts;
}

type SourceReader<T> = (scoped: Request, company: Company) => Promise<T>;

/** Runs `run` in one source company, or returns null when it is closed to the user. */
export function withSource<T>(
  req: Request,
  targetId: number,
  accessible: ReadonlySet<number>,
  query: Request["query"],
  run: SourceReader<T>
): Promise<T | null> {
  return openSource(req, { targetId, accessible, query }, run);
}

/** withSource for one company of a list, judged on the facts the list already read. */
export function withListedSource<T>(
  req: Request,
  targetId: number,
  facts: SourceFacts,
  run: SourceReader<T>
): Promise<T | null> {
  return openSource(req, { targetId, accessible: facts.accessible, query: {}, facts }, run);
}

/** Only after canonical membership is proven, derive a request-local source
 * company. Never mutate the real session or loosen the target database scope. */
async function openSource<T>(
  req: Request,
  { targetId, accessible, query, facts }: SourceTarget,
  run: SourceReader<T>
): Promise<T | null> {
  if (!accessible.has(targetId)) return null;
  // Without a role row the canonical lookup decides, as for a single source.
  const knownContext = facts ? permissionContextFromRoleRows(facts.userId, targetId, facts.roleRows) : null;
  const scoped = Object.create(req) as Request;
  Object.defineProperties(scoped, {
    session: { value: { ...req.session, currentCompanyId: targetId, factoryCompanyId: undefined } },
    query: { value: query },
    _activeCompanyPermissionContext: { value: knownContext ?? undefined, writable: true },
  });
  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(targetId), async () => {
    const company = facts ? facts.companies.get(targetId) : await storage.getCompanyById(targetId);
    if (!company?.active || !isGlobalLedgerCompanyType(company.companyType)) return null;
    try {
      if (!(await allowed(scoped, facts))) return null;
    } catch (error) {
      if (error instanceof ActiveCompanyPermissionContextError) return null;
      throw error;
    }
    const context = defined(scoped._activeCompanyPermissionContext, "active company permission context");
    scoped.session.currentRole = context.role;
    return runWithCompanyRequestRuntimeContext(
      {
        userId: context.userId,
        companyId: targetId,
        authorizedCompanyIds: [],
        role: context.role,
        developerBypass: context.developerBypass,
        method: req.method,
        path: req.path,
      },
      () => run(scoped, company)
    );
  });
}

export async function accessibleFromActive(req: Request): Promise<Set<number> | null> {
  const context = await resolveCanonicalContext(req, false);
  const company = await storage.getCompanyById(context.companyId);
  if (!company?.active || !isGlobalLedgerCompanyType(company.companyType) || !(await allowed(req))) return null;
  const accessible = await getAccessibleCompanyIds(context.userId);
  return accessible.has(context.companyId) ? accessible : null;
}

export function deny(res: Response) {
  return res.status(403).json({ message: "Global Ledger is not available for this company or your permissions." });
}

export function fail(res: Response, error: unknown) {
  if (error instanceof ActiveCompanyPermissionContextError) return deny(res);
  return res.status(500).json({ message: "Unable to load Global Ledger. Please try again." });
}
