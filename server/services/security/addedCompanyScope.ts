import { and, eq, inArray } from "drizzle-orm";
import { intercompanyTrades } from "@shared/schema";
import { db } from "../../db";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "./databaseScopeRuntimeContext";

/**
 * Runs one piece of a request that also needs rows of `companyIds`, such as the
 * parent whose supplier list a company inherits, or a container of another
 * company the user belongs to. Row security otherwise shows the request its
 * own company only. The company ids must come from the database (memberships or
 * a stored link), never from the request, and `work` must itself name the rows
 * it wants and check the user may have them.
 */
export function runWithAddedCompanies<T>(companyIds: Iterable<number>, work: () => PromiseLike<T>): Promise<T> {
  // Awaited inside the scope: a query builder only runs once it is awaited.
  const run = async () => await work();
  const scope = getDatabaseScopeRuntimeContext();
  if (scope?.kind !== "tenant") return run();

  const already = scope.scopeMode === "authorized-companies" ? scope.authorizedCompanyIds : [];
  return runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(scope.companyId, [...already, ...companyIds], "authorized-companies"),
    run
  );
}

/**
 * `runWithAddedCompanies` over every company the user belongs to, for a page
 * that opens their records in any of them. Nothing is added without a user.
 */
export async function runWithUserCompanies<T>(userId: string | undefined, work: () => PromiseLike<T>): Promise<T> {
  if (!userId || getDatabaseScopeRuntimeContext()?.kind !== "tenant") return await work();
  return runWithAddedCompanies(await getAccessibleCompanyIds(userId), work);
}

/** `runWithAddedCompanies` over the companies that `sellerCompanyId` sold these physical containers to. */
export async function runWithLinkedBuyers<T>(
  sellerCompanyId: number,
  containerIds: number[],
  work: () => PromiseLike<T>
): Promise<T> {
  if (!containerIds.length || getDatabaseScopeRuntimeContext()?.kind !== "tenant") return await work();
  const buyers = await db
    .selectDistinct({ id: intercompanyTrades.destinationCompanyId })
    .from(intercompanyTrades)
    .where(
      and(
        eq(intercompanyTrades.sourceCompanyId, sellerCompanyId),
        inArray(intercompanyTrades.physicalContainerId, containerIds),
        eq(intercompanyTrades.state, "active")
      )
    );
  return runWithAddedCompanies(
    buyers.map((buyer) => buyer.id),
    work
  );
}
