import { eq, or, sql } from "drizzle-orm";
import { companies } from "@shared/schema";
import { db } from "../../db";
import {
  createTenantDatabaseScope,
  type TenantDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import type { EffectiveRouteAccess } from "./routeAccessManifest";

/** The company's own parent and direct subsidiaries, as stored; never a caller-supplied company. */
async function companyFamilyIds(companyId: number): Promise<number[]> {
  const parentOfCompany = sql`(SELECT own.parent_company_id FROM companies own WHERE own.id = ${companyId})`;
  const rows = await db
    .select({ id: companies.id })
    .from(companies)
    .where(or(eq(companies.parentCompanyId, companyId), sql`${companies.id} = ${parentOfCompany}`));
  return rows.map((row) => row.id);
}

/**
 * The database scope of a route declared `company-family`: the bound company
 * plus its parent and direct subsidiaries, whose agent and supplier accounts
 * the page shows. Only rows become visible. The request's authorized companies
 * stay as they were, so a posting into one of these companies is still refused
 * unless the user's membership there was checked.
 */
export async function withCompanyFamily(
  scope: TenantDatabaseScopeRuntimeContext,
  access: EffectiveRouteAccess
): Promise<TenantDatabaseScopeRuntimeContext> {
  if (!access.crossCompany.has("company-family")) return scope;
  const family = await companyFamilyIds(scope.companyId);
  // Companies merely named by the caller stay out unless the scope already covered them.
  const covered = scope.scopeMode === "authorized-companies" ? scope.authorizedCompanyIds : [];
  return createTenantDatabaseScope(scope.companyId, [...covered, ...family], "authorized-companies");
}
