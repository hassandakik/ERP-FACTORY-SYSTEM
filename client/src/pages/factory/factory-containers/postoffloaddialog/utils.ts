/**
 * Pure helpers and lookup tables for the PostOffloadDialog page.
 *
 * Extracted from PostOffloadDialog.tsx during the Phase 4 god-file split.
 */
import {queryClient} from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";

export function invalidateChargeQueries(containerId: number) {
  queryClient.invalidateQueries({ queryKey: [API.factory.containers.path] });
  queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
  queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/by-container"] });
  queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith("/api/factory/raw-stock/history/");
    },
  });
  queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
  queryClient.invalidateQueries({ queryKey: [API.factory.bales.path], refetchType: "active" });
  queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
  queryClient.invalidateQueries({ queryKey: ["/api/factory/suppliers/with-balances"] });
  queryClient.invalidateQueries({ queryKey: ["/api/factory/production-value-report"] });
  queryClient.invalidateQueries({ queryKey: [`/api/factory/containers/${containerId}/post-offload-charges`] });
  queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
}
