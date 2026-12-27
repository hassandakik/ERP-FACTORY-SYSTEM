// Extracted from ./useFactoryPosSaleActions.ts to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest, queryClient } from "@/lib/queryClient";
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
  toast,
}: FactoryPosSaleMutationParams) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return useMutation({
    onSettled: () => refSacCheckoutGate.finishCheckout(),
    mutationFn: (data: unknown) => apiRequest("PUT", `/api/factory/pos/sales/${editSaleId}`, data),
    onSuccess: async (res) => {
      const data = await res.json();
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales", editSaleId] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      toast({
        title: t("factory-sales.saleUpdated"),
        description: t("factory-sales.saved", { saleNumber: String(data.saleNumber || editSaleData?.saleNumber) }),
      });
      navigate("/factory/daybook");
    },
    onError: (err: ClientErrorLike) => {
      toast({
        title: t("factory-sales.updateFailed"),
        description: err.message || t("factory-sales.failedToUpdateSale"),
        variant: "destructive",
      });
    },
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
