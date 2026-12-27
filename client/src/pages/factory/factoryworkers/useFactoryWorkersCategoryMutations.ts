// Extracted from ./useFactoryWorkersRosterModel.ts
import { useSaveAction } from "@/hooks/use-save-action";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { useFactoryWorkersRosterState } from "./useFactoryWorkersRosterState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function useFactoryWorkersCategoryMutations({
  setCategoryDialogOpen,
  recordChanges,
}: Pick<ReturnType<typeof useFactoryWorkersRosterState>, "setCategoryDialogOpen" | "recordChanges">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const createCatMutation = useSaveAction({
    mutationFn: (data: { name: string; workerIds: number[] }) =>
      factoryApiRequest("POST", "/api/factory/worker-categories", data),
    invalidate: [["/api/factory/worker-categories"]],
    success: t("factory-staff.categoryCreated"),
    onSaved: () => {
      setCategoryDialogOpen(false);
    },
    errorTitle: t("factory-staff.saveFailed"),
  });

  const updateCatMutation = useSaveAction({
    mutationFn: (data: { id: number; name: string; workerIds: number[] }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("PATCH", `/api/factory/worker-categories/${data.id}`, {
        name: data.name,
        workerIds: data.workerIds,
      });
    },
    invalidate: [["/api/factory/worker-categories"]],
    success: t("factory-staff.categoryUpdated"),
    onSaved: () => {
      setCategoryDialogOpen(false);
    },
    errorTitle: t("factory-staff.updateFailed"),
  });

  const deleteCatMutation = useSaveAction({
    mutationFn: (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return factoryApiRequest("DELETE", `/api/factory/worker-categories/${id}`);
    },
    invalidate: [["/api/factory/worker-categories"]],
    success: t("factory-staff.categoryDeleted"),
    errorTitle: t("factory-staff.deleteFailed"),
  });
  return { createCatMutation, updateCatMutation, deleteCatMutation };
}
