// Extracted from ./useFactoryWorkersRosterModel.ts
import { saveErrorToast } from "@/lib/saveErrorToast";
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
    onError: saveErrorToast(toast, { title: "Save failed" }),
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
    onError: saveErrorToast(toast, { title: "Update failed" }),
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
    onError: saveErrorToast(toast, { title: "Delete failed" }),
  });
  return { createCatMutation, updateCatMutation, deleteCatMutation };
}
