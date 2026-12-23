// Extracted from ./useFactorySuppliersMutations.ts
import { useMutation } from "@tanstack/react-query";
import { changeExisting, refreshSuppliers } from "./refreshSuppliers";
import type { MoveResult, OpeningCommissionUpdatePayload } from "./useFactorySuppliersModelTypes";
import type { useFactorySuppliersDataModel } from "./useFactorySuppliersDataModel";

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
  const moveContainerMutation = useMutation({
    mutationFn: async ({ containerId, targetSupplierId }: { containerId: number; targetSupplierId: number }) => {
      const response = await changeExisting(
        recordChanges,
        "POST",
        `/api/factory/containers/${containerId}/move-supplier`,
        {
          targetSupplierId,
        }
      );
      return response.json() as Promise<MoveResult>;
    },
    onSuccess: (data) => {
      setMoveContainerDialog({ open: false, containerId: null, containerRef: "" });
      refreshSuppliers();
      toast({ title: `Moved to ${data.toSupplierName}`, description: `Was under ${data.fromSupplierName}` });
    },
    onError: (error: Error) => toast({ title: "Move failed", description: error.message, variant: "destructive" }),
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
        title: `${results.length} container${results.length !== 1 ? "s" : ""} assigned to ${results[0]?.toSupplierName}`,
      });
    },
    onError: (error: Error) => {
      refreshSuppliers();
      toast({ title: "Assignment failed", description: error.message, variant: "destructive" });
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
    onError: (error: Error) =>
      toast({ title: "Failed to save commission", description: error.message, variant: "destructive" }),
  });
  return { moveContainerMutation, assignContainersMutation, updateObCommissionMutation };
}
