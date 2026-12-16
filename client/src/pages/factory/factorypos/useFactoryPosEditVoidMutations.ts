// Extracted from ./useFactoryPosSaleActions.ts to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { coldStartReadOnlyActive } from "@/lib/offline/coldStartState";
import { invalidateRefSacReports } from "../bales-hub/invalidateRefSacReports";
import { invalidateRefSacStock } from "./factoryPosRefSacInvalidation";
import type { FactoryPosSaleMutationParams } from "./useFactoryPosSaleMutations";
import { API } from "@/lib/api/endpoints";

export function useFactoryPosEditSaleMutation({
  editSaleData,
  editSaleId,
  locationId,
  navigate,
  refSacCheckoutGate,
  toast,
}: FactoryPosSaleMutationParams) {
  return useMutation({
    onSettled: () => refSacCheckoutGate.finishCheckout(),
    mutationFn: (data: unknown) => apiRequest("PUT", `/api/factory/pos/sales/${editSaleId}`, data),
    onSuccess: async (res) => {
      const data = await res.json();
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales", editSaleId] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory", locationId] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      toast({ title: "Sale updated", description: `${data.saleNumber || editSaleData?.saleNumber} saved` });
      navigate("/factory/daybook");
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Update failed", description: err.message || "Failed to update sale", variant: "destructive" });
    },
  });
}

export function useFactoryPosVoidSaleMutation({ locationId, sales, setVoidId, toast }: FactoryPosSaleMutationParams) {
  return useMutation({
    mutationFn: (id: number) => {
      if (sales?.find((sale) => sale.id === id)?.hasRefSacs && (isKnownOffline() || coldStartReadOnlyActive())) {
        throw new Error("REF SAC sale reversals require the online factory database.");
      }
      return apiRequest("DELETE", `/api/factory/pos/sales/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/pos/sales"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory", locationId] });
      invalidateRefSacStock();
      void invalidateRefSacReports();
      setVoidId(null);
      toast({ title: "Sale voided" });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Void failed", description: err.message, variant: "destructive" });
    },
  });
}
