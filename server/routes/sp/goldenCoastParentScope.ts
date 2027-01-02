/**
 * Lets a Golden Coast offload, or its reversal, also write in the parent company.
 *
 * Making a till sale optional retires its cash settlement and posting it again
 * posts that settlement again, and one of those vouchers is in the parent
 * company. A request is pinned to one company, so the parent is checked here
 * on its own, the way the till's request is when it names the parent:
 *
 *  - only a Golden Coast company gets it;
 *  - the parent is that company's own `parent_company_id` in the database,
 *    never a value from the request;
 *  - the requesting user must be a member of the parent.
 *
 * When any of these fails the request goes on pinned to its one company. The
 * offload and its reversal still work, and a sale whose settlement cannot be
 * reached is left as it is and counted.
 */
import type { NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { companies } from "@shared/schema";
import { db } from "../../db";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import {
  getCompanyRequestRuntimeContext,
  runWithCompanyRequestRuntimeContext,
  type CompanyRequestRuntimeContext,
} from "../../services/security/companyRequestRuntimeContext";
import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { isGoldenCoastCompany } from "../../services/sp/goldenCoastCompany";

/** The parent of the request's Golden Coast company when its user belongs to both, else null. */
async function verifiedParentCompanyId(request: CompanyRequestRuntimeContext): Promise<number | null> {
  const companyId = request.companyId;
  if (!(await isGoldenCoastCompany(db, companyId))) return null;
  const [company] = await db
    .select({ parentCompanyId: companies.parentCompanyId })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  const parentCompanyId = Number(company?.parentCompanyId ?? 0);
  if (!Number.isInteger(parentCompanyId) || parentCompanyId <= 0 || parentCompanyId === companyId) return null;
  const accessible = await getAccessibleCompanyIds(request.userId);
  return accessible.has(parentCompanyId) ? parentCompanyId : null;
}

export async function authorizeGoldenCoastParent(_req: Request, _res: Response, next: NextFunction): Promise<void> {
  const request = getCompanyRequestRuntimeContext();
  if (!request || getDatabaseScopeRuntimeContext()?.kind !== "tenant") return next();
  try {
    const parentCompanyId = await verifiedParentCompanyId(request);
    if (parentCompanyId === null || request.authorizedCompanyIds?.includes(parentCompanyId)) return next();
    const authorizedCompanyIds = [...new Set([...(request.authorizedCompanyIds ?? []), parentCompanyId])];
    runWithCompanyRequestRuntimeContext({ ...request, authorizedCompanyIds }, () =>
      runWithDatabaseScopeRuntimeContext(
        createTenantDatabaseScope(request.companyId, authorizedCompanyIds, "authorized-companies"),
        next
      )
    );
  } catch (error) {
    next(error);
  }
}
