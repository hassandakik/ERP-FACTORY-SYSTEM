import { refreshListsAndWait } from "@/lib/refreshGroups";

/** All views of independent stock/valuation must refresh after its lifecycle
 * changes. Query family matching also covers filtered and company-scoped keys. */
export function invalidateRefSacReports() {
  return refreshListsAndWait([
    {
      predicate: ({ queryKey }) =>
        typeof queryKey[0] === "string" &&
        (queryKey[0].startsWith("/api/factory/stock-query-report/ref-sacs") ||
          queryKey[0].startsWith("/api/factory/location-inventory/ref-sacs") ||
          queryKey[0] === "/api/factory/net-position"),
    },
  ]);
}
