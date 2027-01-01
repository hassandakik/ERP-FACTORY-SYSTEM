// Extracted from ./useFactoryPosSaleActions.ts to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { coldStartReadOnlyActive } from "@/lib/offline/coldStartState";
import { invalidateRefSacReports } from "../bales-hub/invalidateRefSacReports";
import { invalidateRefSacStock } from "./factoryPosRefSacInvalidation";
import type { FactoryPosSaleMutationParams } from "./useFactoryPosSaleMutations";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function useFactoryPosEditSaleMutation({
  editSaleData,
  editSaleId,
  navigate,
  refSacCheckoutGate,
}: FactoryPosSaleMutationParams) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return useSaveAction({
    mutationFn: async (data: unknown): Promise<{ saleNumber?: string }> => {
      const res = await apiRequest("PUT", `/api/factory/pos/sales/${editSaleId}`, data);
      return res.json();
    },
    invalidate: [
      ["/api/factory/pos/sales"],
      ["/api/factory/pos/sales", editSaleId],
      ["/api/factory/location-inventory"],
      [API.factory.daybook.path],
    ],
    success: (data) => ({
      title: t("factory-sales.saleUpdated"),
      description: t("factory-sales.saved", { saleNumber: String(data.saleNumber || editSaleData?.saleNumber) }),
    }),
    onSaved: () => {
      navigate("/factory/daybook");
      refSacCheckoutGate.finishCheckout();
    },
    errorTitle: t("factory-sales.updateFailed"),
    errorFallback: t("factory-sales.failedToUpdateSale"),
    onFailed: () => refSacCheckoutGate.finishCheckout(),
  });
}

export function useFactoryPosVoidSaleMutation({ sales, setVoidId }: FactoryPosSaleMutationParams) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return useSaveAction({
    mutationFn: (id: number) => {
      if (sales?.find((sale) => sale.id === id)?.hasRefSacs && (isKnownOffline() || coldStartReadOnlyActive())) {
        throw new Error(t("factory-sales.refSacSaleReversals"));
      }
      return apiRequest("DELETE", `/api/factory/pos/sales/${id}`);
    },
    invalidate: [["/api/factory/pos/sales"], ["/api/factory/location-inventory"]],
    success: t("factory-sales.saleVoided"),
    onSaved: () => {
      invalidateRefSacStock();
      void invalidateRefSacReports();
      setVoidId(null);
    },
    errorTitle: t("factory-sales.voidFailed"),
  });
}
