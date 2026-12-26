// Extracted from ./useFactoryWorkersRosterModel.ts
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { useFactoryWorkersRosterState } from "./useFactoryWorkersRosterState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useFactoryWorkersCategoryMutations({
  setCategoryDialogOpen,
  toast,
  recordChanges,
}: Pick<ReturnType<typeof useFactoryWorkersRosterState>, "setCategoryDialogOpen" | "toast" | "recordChanges">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const createCatMutation = useMutation({
    mutationFn: (data: { name: string; workerIds: number[] }) =>
      factoryApiRequest("POST", "/api/factory/worker-categories", data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-categories"] });
      setCategoryDialogOpen(false);
      toast({ title: t("factory-staff.categoryCreated") });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.saveFailed") }),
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
      toast({ title: t("factory-staff.categoryUpdated") });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.updateFailed") }),
  });

  const deleteCatMutation = useMutation({
    mutationFn: (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("DELETE", `/api/factory/worker-categories/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-categories"] });
      toast({ title: t("factory-staff.categoryDeleted") });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.deleteFailed") }),
  });
  return { createCatMutation, updateCatMutation, deleteCatMutation };
}
