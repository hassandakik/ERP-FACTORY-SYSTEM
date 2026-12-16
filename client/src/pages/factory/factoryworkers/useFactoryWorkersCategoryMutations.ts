// Extracted from ./useFactoryWorkersRosterModel.ts
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { useFactoryWorkersRosterState } from "./useFactoryWorkersRosterState";

export function useFactoryWorkersCategoryMutations({
  setCategoryDialogOpen,
  toast,
  recordChanges,
}: Pick<ReturnType<typeof useFactoryWorkersRosterState>, "setCategoryDialogOpen" | "toast" | "recordChanges">) {
  const createCatMutation = useMutation({
    mutationFn: (data: { name: string; workerIds: number[] }) =>
      factoryApiRequest("POST", "/api/factory/worker-categories", data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-categories"] });
      setCategoryDialogOpen(false);
      toast({ title: "Category created" });
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const updateCatMutation = useMutation({
    mutationFn: (data: { id: number; name: string; workerIds: number[] }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("PATCH", `/api/factory/worker-categories/${data.id}`, {
        name: data.name,
        workerIds: data.workerIds,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-categories"] });
      setCategoryDialogOpen(false);
      toast({ title: "Category updated" });
    },
    onError: (e: Error) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  const deleteCatMutation = useMutation({
    mutationFn: (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("DELETE", `/api/factory/worker-categories/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-categories"] });
      toast({ title: "Category deleted" });
    },
    onError: (e: Error) => toast({ title: "Delete failed", description: e.message, variant: "destructive" }),
  });
  return { createCatMutation, updateCatMutation, deleteCatMutation };
}
