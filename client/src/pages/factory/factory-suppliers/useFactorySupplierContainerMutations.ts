// Extracted from ./useFactorySuppliersMutations.ts
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { responseMessage, type MoveResult, type OpeningCommissionUpdatePayload } from "./useFactorySuppliersModelTypes";
import type { useFactorySuppliersDataModel } from "./useFactorySuppliersDataModel";
import { API } from "@/lib/api/endpoints";

export function useFactorySupplierContainerMutations({
  parentViewSupplierId,
  recordChanges,
  setAssignTarget,
  setEditObComm,
  setMoveContainerDialog,
  setMoveTargetSupplierId,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactorySuppliersDataModel>>,
  | "parentViewSupplierId"
  | "recordChanges"
  | "setAssignTarget"
  | "setEditObComm"
  | "setMoveContainerDialog"
  | "setMoveTargetSupplierId"
  | "toast"
>) {
  const moveContainerMutation = useMutation({
    mutationFn: async ({ containerId, targetSupplierId }: { containerId: number; targetSupplierId: number }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await factoryApiRequest("POST", `/api/factory/containers/${containerId}/move-supplier`, {
        targetSupplierId,
      });
      if (!response.ok)
        throw new Error(responseMessage(await response.json().catch(() => ({})), "Failed to move container"));
      return response.json() as Promise<MoveResult>;
    },
    onSuccess: (data) => {
      setMoveContainerDialog({ open: false, containerId: null, containerRef: "" });
      setMoveTargetSupplierId("");
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      toast({ title: `Moved to ${data.toSupplierName}`, description: `Was under ${data.fromSupplierName}` });
    },
    onError: (error: Error) => toast({ title: "Move failed", description: error.message, variant: "destructive" }),
  });

  const assignContainersMutation = useMutation({
    mutationFn: async ({ containerIds, targetSupplierId }: { containerIds: number[]; targetSupplierId: number }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const results: MoveResult[] = [];
      for (const containerId of containerIds) {
        const response = await factoryApiRequest("POST", `/api/factory/containers/${containerId}/move-supplier`, {
          targetSupplierId,
        });
        if (!response.ok)
          throw new Error(
            `Container ${containerId}: ${responseMessage(await response.json().catch(() => ({})), "Failed")}`
          );
        results.push((await response.json()) as MoveResult);
      }
      return results;
    },
    onSuccess: (results) => {
      setAssignTarget(null);
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      void queryClient.invalidateQueries({
        queryKey: [API.factory.suppliers.path, parentViewSupplierId, "direct-containers"],
      });
      toast({
        title: `${results.length} container${results.length !== 1 ? "s" : ""} assigned to ${results[0]?.toSupplierName}`,
      });
    },
    onError: (error: Error) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      void queryClient.invalidateQueries({
        queryKey: [API.factory.suppliers.path, parentViewSupplierId, "direct-containers"],
      });
      toast({ title: "Assignment failed", description: error.message, variant: "destructive" });
    },
  });

  const updateObCommissionMutation = useMutation({
    mutationFn: async (data: OpeningCommissionUpdatePayload) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("PATCH", `/api/factory/raw-stock/opening-balance/${data.rawStockId}`, data);
    },
    onSuccess: () => {
      setEditObComm(null);
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
    },
  });
  return { moveContainerMutation, assignContainersMutation, updateObCommissionMutation };
}
