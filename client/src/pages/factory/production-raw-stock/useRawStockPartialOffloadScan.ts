// Extracted from ./useRawStockRecalculate.ts
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { PartialOffloadApplyResponse, RecalcRow } from "./rawstockrecalculate/types";
import { getRawStockErrorMessage, useRawStockRecalculateData } from "./getRawStockErrorMessage";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function useRawStockPartialOffloadScan({
  activeTab,
  modeApiRequest,
  toast,
}: Pick<Awaited<ReturnType<typeof useRawStockRecalculateData>>, "activeTab" | "modeApiRequest" | "toast">) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  // ── Partial-offload legacy fix scan ──────────────────────────────────────
  const {
    data: partialOffloadScan,
    error: partialOffloadError,
    isLoading: partialOffloadLoading,
    refetch: refetchPartialOffload,
  } = useQuery<{ affected: RecalcRow[]; skippedFx: RecalcRow[]; totalScanned: number }>({
    queryKey: ["/api/factory/raw-stock/recalc/partial-offload-scan"],
    queryFn: async () => {
      const res = await modeApiRequest("GET", "/api/factory/raw-stock/recalc/partial-offload-scan");
      return res.json();
    },
    enabled: activeTab === "partialfix",
  });

  const partialOffloadApplyMutation = useMutation({
    mutationFn: async () => {
      const dryRun = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/partial-offload-scan/apply", {});
      const dryRunData = await dryRun.json();
      if (!dryRunData.confirmationToken) {
        return dryRunData; // nothing to fix
      }
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/partial-offload-scan/apply", {
        confirm: true,
        confirmationToken: dryRunData.confirmationToken,
      });
      return res.json() as Promise<PartialOffloadApplyResponse>;
    },
    onSuccess: (data) => {
      if (!data.applied) {
        toast({ title: t("factory-raw.nothingToFix"), description: t("factory-raw.allPartialOffloadContainers") });
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/partial-offload-scan"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/preview"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/full-audit"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      toast({
        title: t("factory-raw.partialOffloadCostsCorrected"),
        description: t("factory-raw.fixedContainerSSkipped", {
          applied: String(data.applied),
          skipped: String(data.skipped),
        }),
      });
    },
    onError: (err: unknown) => {
      toast({ title: t("factory-raw.fixFailed"), description: getRawStockErrorMessage(err), variant: "destructive" });
    },
  });
  return {
    partialOffloadApplyMutation,
    partialOffloadError,
    partialOffloadLoading,
    partialOffloadScan,
    refetchPartialOffload,
  };
}
