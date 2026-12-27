import { useAppMode } from "@/contexts/AppModeContext";
import { useSaveAction } from "@/hooks/use-save-action";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { API } from "@/lib/api/endpoints";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { getApiRequest } from "@/lib/factoryApi";

interface WipersCleanup {
  baleIds: number[];
  supervisorUsername: string;
  supervisorPassword: string;
}

/** Takes the ticked wiper bales out of stock, with a supervisor's approval, so they can be entered again. */
export function useWipersCleanup(cleanup: WipersCleanup, onSaved: () => void) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const modeApiRequest = getApiRequest(useAppMode());
  return useSaveAction({
    mutationFn: async () => {
      const response = await modeApiRequest("POST", erpEndpoints.removeStockBales, {
        ...cleanup,
        reason: "Wipers stock cleanup before re-entry",
      });
      return await response.json();
    },
    invalidate: [{ queryKey: [API.factory.bales.path], refetchType: "active" }],
    success: (data) => ({
      title: t("factory-raw.balesRemoved"),
      description: t("factory-raw.balesRemovedFromStock", { removed: String(data.removed) }),
    }),
    onSaved,
    errorTitle: t("factory-raw.removalFailed"),
  });
}
