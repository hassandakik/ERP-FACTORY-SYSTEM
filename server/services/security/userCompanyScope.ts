import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { runWithAddedCompanies } from "./addedCompanyScope";
import { getDatabaseScopeRuntimeContext } from "./databaseScopeRuntimeContext";

/**
 * `runWithAddedCompanies` over every company the user belongs to, for a page
 * that opens their records in any of them. Nothing is added without a user.
 */
export async function runWithUserCompanies<T>(userId: string | undefined, work: () => PromiseLike<T>): Promise<T> {
  if (!userId || getDatabaseScopeRuntimeContext()?.kind !== "tenant") return await work();
  return runWithAddedCompanies(await getAccessibleCompanyIds(userId), work);
}
