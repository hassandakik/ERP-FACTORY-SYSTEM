/**
 * Pure helpers and lookup tables for the PostOffloadDialog page.
 *
 * Extracted from PostOffloadDialog.tsx during the Phase 4 god-file split.
 */
import { queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";

export function invalidateChargeQueries(containerId: number) {
  void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path] });
  void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/by-container"] });
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith("/api/factory/raw-stock/history/");
    },
  });
  void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
  void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path], refetchType: "active" });
  void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/suppliers/with-balances"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-value-report"] });
  void queryClient.invalidateQueries({ queryKey: [`/api/factory/containers/${containerId}/post-offload-charges`] });
  void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
}
