import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
// Extracted from ./useFactorySuppliersMutations.ts
import { useMutation } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { changeExisting, refreshSuppliers } from "./refreshSuppliers";
import type { MoveResult, OpeningCommissionUpdatePayload } from "./useFactorySuppliersModelTypes";
import type { useFactorySuppliersDataModel } from "./useFactorySuppliersDataModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useFactorySupplierContainerMutations({
  recordChanges,
  setAssignTarget,
  setEditObComm,
  setMoveContainerDialog,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactorySuppliersDataModel>>,
  "recordChanges" | "setAssignTarget" | "setEditObComm" | "setMoveContainerDialog" | "toast"
>) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const moveContainerMutation = useSaveAction({
    mutationFn: createMoveContainerRequest({ recordChanges }),
    success: (data) => ({
      title: t("factory-suppliers.movedTo", { toSupplierName: String(data.toSupplierName) }),
      description: t("factory-suppliers.wasUnder", { fromSupplierName: String(data.fromSupplierName) }),
    }),
    onSaved: () => {
      setMoveContainerDialog({ open: false, containerId: null, containerRef: "" });
      refreshSuppliers();
    },
    errorTitle: t("factory-suppliers.moveFailed"),
  });

  const assignContainersMutation = useMutation({
    mutationFn: async ({ containerIds, targetSupplierId }: { containerIds: number[]; targetSupplierId: number }) => {
      const results: MoveResult[] = [];
      for (const containerId of containerIds) {
        const response = await changeExisting(
          recordChanges,
          "POST",
          `/api/factory/containers/${containerId}/move-supplier`,
          {
            targetSupplierId,
          }
        );
        results.push((await response.json()) as MoveResult);
      }
      return results;
    },
    onSuccess: (results) => {
      setAssignTarget(null);
      refreshSuppliers();
      toast({
        title: t("factory-suppliers.containersAssignedTo", {
          count: results.length,
          count2: String(results.length),
          toSupplierName: String(results[0]?.toSupplierName),
        }),
      });
    },
    onError: (error: Error) => {
      refreshSuppliers();
      toast({ title: t("factory-suppliers.assignmentFailed"), description: error.message, variant: "destructive" });
    },
  });

  const updateObCommissionMutation = useMutation({
    mutationFn: async (data: OpeningCommissionUpdatePayload) => {
      return changeExisting(recordChanges, "PATCH", `/api/factory/raw-stock/opening-balance/${data.rawStockId}`, data);
    },
    onSuccess: () => {
      setEditObComm(null);
      refreshSuppliers();
    },
    onError: saveErrorToast(toast, { title: t("factory-suppliers.failedToSaveCommission") }),
  });
  return { moveContainerMutation, assignContainersMutation, updateObCommissionMutation };
}

function createMoveContainerRequest({ recordChanges }: { recordChanges: ExistingRecordChangeAccess }) {
  return async ({ containerId, targetSupplierId }: { containerId: number; targetSupplierId: number }) => {
    const response = await changeExisting(
      recordChanges,
      "POST",
      `/api/factory/containers/${containerId}/move-supplier`,
      {
        targetSupplierId,
      }
    );
    return response.json() as Promise<MoveResult>;
  };
}
