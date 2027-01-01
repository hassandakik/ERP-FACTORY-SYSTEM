// Extracted from ./useFactoryLocationInventoryActions.ts
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest, keyStartsWith } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";
import type { FactoryProformaLine, ProformaMutationResult, RemoveBalesResult } from "./types";
import { useFactoryLocationInventoryState } from "./useFactoryLocationInventoryState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

function invalidateAfterBaleRemoval(locationId: number | undefined) {
  refreshLists([
    [`/api/factory/location-inventory/${locationId}`],
    { queryKey: [API.factory.bales.path], refetchType: "active" },
    [API.factory.daybook.path],
    ["/api/factory/customer-orders/loading-list/priority-scan-configs"],
    ["/api/factory/customer-orders/loading-list"],
  ]);
}

export function useFactoryLocationInventoryProformaMutations({
  isSilentAutoSaveRef,
  modeApiRequest,
  navigate,
  recordChanges,
  selectedLocation,
  setDeleteDialogOpen,
  setDeleteProduct,
  setRenameDialogOpen,
  setSavedProformaId,
  setSelectedLocation,
}: Pick<
  Awaited<ReturnType<typeof useFactoryLocationInventoryState>>,
  | "isSilentAutoSaveRef"
  | "modeApiRequest"
  | "navigate"
  | "recordChanges"
  | "selectedLocation"
  | "setDeleteDialogOpen"
  | "setDeleteProduct"
  | "setRenameDialogOpen"
  | "setSavedProformaId"
  | "setSelectedLocation"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const bulkCreateMutation = useSaveAction({
    mutationFn: async (data: {
      customerId: number;
      name: string;
      destination: string;
      isActive: boolean;
      lines: FactoryProformaLine[];
    }): Promise<ProformaMutationResult> => {
      const res = await modeApiRequest("POST", "/api/factory/customer-proformas/bulk", data);
      return await res.json();
    },
    invalidate: [{ predicate: keyStartsWith("/api/factory/customer-proformas") }, ["/api/factory/location-inventory"]],
    onSaved: (result: ProformaMutationResult) => setSavedProformaId(result.id),
    errorTitle: t("factory-stock.saveFailed"),
  });

  const replaceLinesMutation = useSaveAction({
    mutationFn: async (data: { id: number; lines: FactoryProformaLine[] }): Promise<ProformaMutationResult> => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await modeApiRequest("PUT", `/api/factory/customer-proformas/${data.id}/replace-lines`, {
        lines: data.lines,
      });
      return await res.json();
    },
    invalidate: [{ predicate: keyStartsWith("/api/factory/customer-proformas") }, ["/api/factory/location-inventory"]],
    success: () =>
      isSilentAutoSaveRef.current
        ? { title: t("factory-stock.autoSaved"), description: t("factory-stock.proformaSavedAutomatically") }
        : { title: t("factory-stock.proformaUpdated"), description: t("factory-stock.linesSavedSuccessfully") },
    onSaved: (result) => {
      const silent = isSilentAutoSaveRef.current;
      isSilentAutoSaveRef.current = false;
      setSavedProformaId(result.id);
      if (!silent) setTimeout(() => navigate("/factory/invoicing?tab=proformas"), 800);
    },
    errorTitle: t("factory-stock.updateFailed"),
    onFailed: () => {
      isSilentAutoSaveRef.current = false;
    },
  });

  const removeBalesMutation = useSaveAction({
    mutationFn: async (data: {
      productId: number;
      locationId: number;
      qty: number;
      supervisorUsername: string;
      supervisorPassword: string;
      reason: string;
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await modeApiRequest("POST", "/api/factory/stock-entry/remove-by-product", data);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || t("factory-stock.failedToRemoveBales"));
      return json;
    },
    success: (result: RemoveBalesResult) => ({
      title: t("factory-stock.removed"),
      description: t("factory-stock.baleSRemovedFrom2", { removed: String(result.removed) }),
    }),
    onSaved: () => {
      invalidateAfterBaleRemoval(selectedLocation?.id);
      setDeleteDialogOpen(false);
      setDeleteProduct(null);
    },
    errorTitle: t("factory-stock.removeFailed"),
  });

  const renameLocationMutation = useSaveAction({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/locations/${id}`, { name });
      return res.json();
    },
    invalidate: [["/api/factory/locations"], [API.locations.list.path]],
    success: (updated) => ({
      title: t("factory-stock.locationRenamed"),
      description: t("factory-stock.renamedTo", { name: String(updated.name) }),
    }),
    onSaved: (updated) => {
      if (selectedLocation?.id === updated.id) {
        setSelectedLocation(updated);
      }
      setRenameDialogOpen(false);
    },
    errorTitle: t("factory-stock.renameFailed"),
  });
  return { bulkCreateMutation, replaceLinesMutation, removeBalesMutation, renameLocationMutation };
}
