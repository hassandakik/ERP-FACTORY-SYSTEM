// Extracted from ./useRawStockRecalculate.ts
import { useQuery } from "@tanstack/react-query";
import type { PartialOffloadApplyResponse, RecalcRow } from "./rawstockrecalculate/types";
import { getRawStockErrorMessage, useRawStockRecalculateData } from "./getRawStockErrorMessage";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import { useSaveAction } from "@/hooks/use-save-action";

export function useRawStockPartialOffloadScan({
  activeTab,
  modeApiRequest,
}: Pick<Awaited<ReturnType<typeof useRawStockRecalculateData>>, "activeTab" | "modeApiRequest">) {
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

  const partialOffloadApplyMutation = useSaveAction({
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
    invalidate: (data) =>
      data.applied
        ? [
            ["/api/factory/raw-stock/recalc/partial-offload-scan"],
            ["/api/factory/raw-stock/recalc/preview"],
            ["/api/factory/raw-stock/recalc/full-audit"],
            [API.factory.rawStock.path],
          ]
        : [],
    success: (data) =>
      data.applied
        ? {
            title: t("factory-raw.partialOffloadCostsCorrected"),
            description: t("factory-raw.fixedContainerSSkipped", {
              applied: String(data.applied),
              skipped: String(data.skipped),
            }),
          }
        : { title: t("factory-raw.nothingToFix"), description: t("factory-raw.allPartialOffloadContainers") },
    errorTitle: t("factory-raw.fixFailed"),
    errorText: getRawStockErrorMessage,
  });
  return {
    partialOffloadApplyMutation,
    partialOffloadError,
    partialOffloadLoading,
    partialOffloadScan,
    refetchPartialOffload,
  };
}
