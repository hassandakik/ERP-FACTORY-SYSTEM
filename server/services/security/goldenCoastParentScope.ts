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
import { eq } from "drizzle-orm";
import { companies } from "@shared/schema";
import { db } from "../../db";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import {
  getCompanyRequestRuntimeContext,
  runWithCompanyRequestRuntimeContext,
  type CompanyRequestRuntimeContext,
} from "./companyRequestRuntimeContext";
import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "./databaseScopeRuntimeContext";
import { isGoldenCoastCompany } from "../sp/goldenCoastCompany";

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

/** Runs work with the parent company added to what the request may write in. */
export type GoldenCoastParentScope = (work: () => void) => void;

/** The scope to run the rest of the request in, or null when it stays pinned to its one company. */
export async function verifiedGoldenCoastParentScope(): Promise<GoldenCoastParentScope | null> {
  const request = getCompanyRequestRuntimeContext();
  const rows = getDatabaseScopeRuntimeContext();
  if (!request || rows?.kind !== "tenant") return null;
  const parentCompanyId = await verifiedParentCompanyId(request);
  if (parentCompanyId === null || request.authorizedCompanyIds?.includes(parentCompanyId)) return null;
  const authorizedCompanyIds = [...new Set([...(request.authorizedCompanyIds ?? []), parentCompanyId])];
  // Rows the route could already read, such as its company family, stay readable.
  const readable = rows.scopeMode === "authorized-companies" ? rows.authorizedCompanyIds : [];
  const databaseScope = createTenantDatabaseScope(
    request.companyId,
    [...readable, ...authorizedCompanyIds],
    "authorized-companies"
  );
  return (work) =>
    runWithCompanyRequestRuntimeContext({ ...request, authorizedCompanyIds }, () =>
      runWithDatabaseScopeRuntimeContext(databaseScope, work)
    );
}
