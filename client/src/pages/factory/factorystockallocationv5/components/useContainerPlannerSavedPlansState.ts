// Extracted from ./ContainerPlannerSavedPlans.tsx to keep that module under the source-size cap.
import { useEffect, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { type MoveSource, type PlanDetail, type PlanLine, type Props } from "./ContainerPlannerSavedPlansTypes";
import { useContainerPlannerSavedPlansData } from "./useContainerPlannerSavedPlansData";

export function useContainerPlannerSavedPlansState({ capacityBales, includeGarbageWipers, previewTotal }: Props) {
  const containerPlannerSavedPlansData = useContainerPlannerSavedPlansData(capacityBales, includeGarbageWipers);
  const {
    toast,
    planName,
    setPlanName,
    selectedPlanId,
    setSelectedPlanId,
    renameValue,
    setRenameValue,
    moveSource,
    setMoveSource,
    moveQty,
    setMoveQty,
    moveDestinationId,
    setMoveDestinationId,
    confirmDelete,
    setConfirmDelete,
    plansQuery,
    detailQuery,
    detail,
    invalidatePlanner,
    saveMutation,
    renameMutation,
    lockMutation,
  } = containerPlannerSavedPlansData;

  const moveMutation = useMutation({
    mutationFn: async ({
      planId,
      source,
      destinationId,
      quantity,
    }: {
      planId: number;
      source: MoveSource;
      destinationId: number;
      quantity: number;
    }) => {
      const response = await apiRequest("POST", `/api/factory/v5/container-plans/${planId}/move`, {
        fromContainerId: source.containerId,
        toContainerId: destinationId,
        articleCode: source.articleCode,
        quantity,
      });
      return (await response.json()) as { plan: PlanDetail };
    },
    onSuccess: (data) => {
      setMoveSource(null);
      setMoveQty("1");
      setMoveDestinationId("");
      invalidatePlanner(data.plan.id);
      toast({ title: "Bales moved" });
    },
    onError: (error: Error) => {
      toast({ title: "Could not move bales", description: error.message, variant: "destructive" });
    },
  });

  const rebalanceMutation = useMutation({
    mutationFn: async (planId: number) => {
      const response = await apiRequest("POST", `/api/factory/v5/container-plans/${planId}/rebalance`, {});
      return (await response.json()) as { plan: PlanDetail };
    },
    onSuccess: (data) => {
      setMoveSource(null);
      invalidatePlanner(data.plan.id);
      toast({
        title: "Unlocked containers rebalanced",
        description: "Locked containers were left unchanged.",
      });
    },
    onError: (error: Error) => {
      toast({ title: "Could not rebalance plan", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (planId: number) => {
      const response = await apiRequest("DELETE", `/api/factory/v5/container-plans/${planId}`);
      return (await response.json()) as { success: boolean };
    },
    onSuccess: () => {
      setSelectedPlanId(null);
      setMoveSource(null);
      setConfirmDelete(false);
      invalidatePlanner();
      toast({ title: "Container plan deleted" });
    },
    onError: (error: Error) => {
      toast({ title: "Could not delete plan", description: error.message, variant: "destructive" });
    },
  });

  const productRows = useMemo(() => {
    if (!detail) return [];
    const map = new Map<string, { articleCode: string; productName: string }>();
    for (const container of detail.containers) {
      for (const line of container.lines) {
        if (!map.has(line.articleCode)) {
          map.set(line.articleCode, { articleCode: line.articleCode, productName: line.productName });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.productName.localeCompare(b.productName) || a.articleCode.localeCompare(b.articleCode)
    );
  }, [detail]);

  const lineLookup = useMemo(() => {
    const map = new Map<string, PlanLine>();
    if (!detail) return map;
    for (const container of detail.containers) {
      for (const line of container.lines) {
        map.set(`${container.id}__${line.articleCode}`, line);
      }
    }
    return map;
  }, [detail]);

  const unlockedDestinations = useMemo(() => {
    if (!detail || !moveSource) return [];
    return detail.containers.filter(
      (container) =>
        !container.isLocked && container.id !== moveSource.containerId && container.totalBales < container.capacityBales
    );
  }, [detail, moveSource]);

  useEffect(() => {
    if (!moveSource) {
      setMoveDestinationId("");
      return;
    }
    if (unlockedDestinations.length > 0) {
      setMoveDestinationId(String(unlockedDestinations[0].id));
    } else {
      setMoveDestinationId("");
    }
  }, [moveSource, unlockedDestinations, setMoveDestinationId]);

  const isBusy =
    saveMutation.isPending ||
    renameMutation.isPending ||
    lockMutation.isPending ||
    moveMutation.isPending ||
    rebalanceMutation.isPending ||
    deleteMutation.isPending;
  return {
    confirmDelete,
    deleteMutation,
    detail,
    detailQuery,
    invalidatePlanner,
    isBusy,
    lineLookup,
    lockMutation,
    moveDestinationId,
    moveMutation,
    moveQty,
    moveSource,
    planName,
    plansQuery,
    previewTotal,
    productRows,
    rebalanceMutation,
    renameMutation,
    renameValue,
    saveMutation,
    selectedPlanId,
    setConfirmDelete,
    setMoveDestinationId,
    setMoveQty,
    setMoveSource,
    setPlanName,
    setRenameValue,
    setSelectedPlanId,
    unlockedDestinations,
  };
}
