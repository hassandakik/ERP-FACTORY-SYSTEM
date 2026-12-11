import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { StatementData } from "@/pages/factory/factorycustomerstatement/statementHelpers";

/**
 * A single company-scoped, cancellable historical Factory customer statement
 * read. A typed client so the statement page does not call fetch() itself;
 * apiRequest cannot be used because the read must honour the query's
 * AbortSignal and answer 404 with null.
 */
export async function fetchFactoryCustomerStatement(
  customerId: string,
  filterDateFrom: string,
  filterDateTo: string,
  signal: AbortSignal
): Promise<StatementData | null> {
  const scope = captureCompanyReadSnapshot();
  // Re-group at each date boundary; never shift a later charge into an older accounting period.
  const params = new URLSearchParams();
  if (filterDateFrom) params.set("dateFrom", filterDateFrom);
  if (filterDateTo) params.set("dateTo", filterDateTo);
  const query = params.toString();
  const response = await fetch(`/api/factory/customers/${customerId}/statement${query ? `?${query}` : ""}`, {
    credentials: "include",
    signal,
  });
  assertCompanyReadSnapshot(scope);
  signal.throwIfAborted();
  if (response.status === 404) return null;
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    assertCompanyReadSnapshot(scope);
    signal.throwIfAborted();
    throw new Error(body?.message || "Failed to fetch statement");
  }
  const data = (await response.json()) as StatementData;
  assertCompanyReadSnapshot(scope);
  signal.throwIfAborted();
  return data;
}
