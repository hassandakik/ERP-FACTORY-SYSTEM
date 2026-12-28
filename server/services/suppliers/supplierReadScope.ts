import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../security/databaseScopeRuntimeContext";

/**
 * Runs one supplier read that also needs rows owned by `ownerCompanyIds`: the
 * parent whose supplier list a company inherits, or the owner of a supplier
 * the company has posted to. Row security otherwise shows the request its own
 * company only. The company ids must come from the database, never from the
 * request, and `read` must itself name the rows it wants.
 */
export function readSuppliersOwnedBy<T>(ownerCompanyIds: readonly number[], read: () => PromiseLike<T>): Promise<T> {
  // Awaited inside the scope: a query builder only runs once it is awaited.
  const run = async () => await read();
  const scope = getDatabaseScopeRuntimeContext();
  if (scope?.kind !== "tenant") return run();

  const already = scope.scopeMode === "authorized-companies" ? scope.authorizedCompanyIds : [];
  return runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(scope.companyId, [...already, ...ownerCompanyIds], "authorized-companies"),
    run
  );
}
