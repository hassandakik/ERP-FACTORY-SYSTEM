/**
 * Pure helpers and lookup tables for the PostOffloadDialog page.
 *
 * Extracted from PostOffloadDialog.tsx during the Phase 4 god-file split.
 */
import { refreshLists } from "@/lib/refreshGroups";
import { API } from "@/lib/api/endpoints";

export function invalidateChargeQueries(containerId: number) {
  refreshLists([
    [API.factory.containers.path],
    [API.factory.rawStock.path],
    ["/api/factory/raw-stock/by-container"],
    {
      predicate: (query) => {
        const key = query.queryKey[0];
        return typeof key === "string" && key.startsWith("/api/factory/raw-stock/history/");
      },
    },
    [API.factory.mixBatches.path],
    { queryKey: [API.factory.bales.path], refetchType: "active" },
    [API.factory.suppliers.path],
    ["/api/factory/suppliers/with-balances"],
    ["/api/factory/production-value-report"],
    [`/api/factory/containers/${containerId}/post-offload-charges`],
    [API.factory.daybook.path],
  ]);
}
