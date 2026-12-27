import { useAppMode } from "@/contexts/AppModeContext";
import { useSaveAction } from "@/hooks/use-save-action";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { API } from "@/lib/api/endpoints";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { getApiRequest } from "@/lib/factoryApi";
import type { ImportBaleRow } from "./ImportBaleRow";

/** Enters the bales read from an Excel file into stock at one warehouse. */
export function useImportBales(locationId: string, rows: ImportBaleRow[], onSaved: () => void) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const modeApiRequest = getApiRequest(useAppMode());
  return useSaveAction({
    mutationFn: async () => {
      const response = await modeApiRequest("POST", erpEndpoints.importFactoryBales, {
        erpLocationId: parseInt(locationId),
        bales: rows,
      });
      return await response.json();
    },
    invalidate: [
      { queryKey: [API.factory.bales.path], refetchType: "active" },
      [erpEndpoints.inStockBales],
      [API.factory.baleProducts.path],
    ],
    success: (result) => ({
      title: t("factory-production.importComplete"),
      description: t("factory-production.baleSImportedSuccessfully", {
        imported: String(result.imported || rows.length),
      }),
    }),
    onSaved,
    errorTitle: t("factory-production.importError"),
  });
}
