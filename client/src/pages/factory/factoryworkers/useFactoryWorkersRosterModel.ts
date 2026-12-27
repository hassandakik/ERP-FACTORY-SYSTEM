// Extracted from ./useFactoryWorkersModel.tsx: roster filters, queries and worker state for the Factory Workers page.
import { useSaveAction } from "@/hooks/use-save-action";
import { factoryApiRequest } from "@/lib/factoryApi";
import { emptyForm } from "./utils";
import type { FactoryWorkerRecord } from "./useFactoryWorkersModel";
import { useFactoryWorkersRosterState } from "./useFactoryWorkersRosterState";
import { useFactoryWorkersCategoryMutations } from "./useFactoryWorkersCategoryMutations";
import { useFactoryWorkersCategoryEditor } from "./useFactoryWorkersCategoryEditor";
import { useFactoryWorkersImportAndReactivate } from "./useFactoryWorkersImportAndReactivate";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

type RosterState = ReturnType<typeof useFactoryWorkersRosterState>;
type WorkerForm = RosterState["formData"];
type TextField = Exclude<keyof typeof emptyForm, "numberOfChildren">;

/**
 * The edit form for a worker: every field falls back to its empty-form default
 * ("" for text, Monthly / Cash for the pay fields), and children to 0 only when missing.
 */
function workerToForm(w: FactoryWorkerRecord): WorkerForm {
  const textFields = Object.keys(emptyForm).filter((key) => key !== "numberOfChildren") as TextField[];
  return {
    ...emptyForm,
    ...Object.fromEntries(textFields.map((key) => [key, w[key] || emptyForm[key]])),
    numberOfChildren: w.numberOfChildren ?? 0,
  };
}

function useWorkerSaveMutations({
  recordChanges,
  setCreateOpen,
  setEditingWorker,
  resetForm,
}: Pick<RosterState, "recordChanges" | "setCreateOpen" | "setEditingWorker"> & { resetForm: () => void }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const createMutation = useSaveAction({
    mutationFn: async (data: WorkerForm) => {
      const res = await factoryApiRequest("POST", API.factory.workers.path, { ...data });
      return res.json();
    },
    success: t("factory-staff.workerAdded"),
    onSaved: () => {
      resetForm();
      setCreateOpen(false);
    },
    errorTitle: t("factory-staff.saveFailed"),
    errorFallback: t("factory-staff.anUnexpectedErrorOccurred"),
  });

  const updateMutation = useSaveAction({
    mutationFn: async ({ id, data }: { id: number; data: WorkerForm }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("PATCH", `/api/factory/workers/${id}`, { ...data });
      return res.json();
    },
    invalidate: [["/api/factory/worker-categories"]],
    success: t("factory-staff.workerUpdated"),
    onSaved: () => {
      resetForm();
      setEditingWorker(null);
    },
    errorTitle: t("factory-staff.updateFailed"),
    errorFallback: t("factory-staff.anUnexpectedErrorOccurred"),
  });
  return { createMutation, updateMutation };
}

export function useFactoryWorkersRosterModel() {
  const factoryWorkersRosterState = useFactoryWorkersRosterState();
  // These three setters stay internal; everything else is returned to the page as is.
  const { setImportLoading, setEditingCategory, setCatWorkerIds, ...rosterState } = factoryWorkersRosterState;
  const { toast, recordChanges, setCategoryDialogOpen, setCatName, setFormData, setEditingWorker } =
    factoryWorkersRosterState;
  const { catName, workers, catWorkerIds, editingCategory } = factoryWorkersRosterState;

  const factoryWorkersCategoryMutations = useFactoryWorkersCategoryMutations({
    setCategoryDialogOpen,
    recordChanges,
  });
  const { createCatMutation, updateCatMutation, deleteCatMutation } = factoryWorkersCategoryMutations;

  const factoryWorkersCategoryEditor = useFactoryWorkersCategoryEditor({
    setEditingCategory,
    setCatName,
    setCatWorkerIds,
    setCategoryDialogOpen,
    catName,
    toast,
    workers,
    catWorkerIds,
    editingCategory,
    updateCatMutation,
    createCatMutation,
  });
  const { openNewCategory, openEditCategory, toggleCatWorker, handleSaveCategory } = factoryWorkersCategoryEditor;
  // ── End Categories ─────────────────────────────────────────────────────────

  const resetForm = () => setFormData({ ...emptyForm });

  const { createMutation, updateMutation } = useWorkerSaveMutations({
    recordChanges,
    setCreateOpen: factoryWorkersRosterState.setCreateOpen,
    setEditingWorker,
    resetForm,
  });

  const factoryWorkersImportAndReactivate = useFactoryWorkersImportAndReactivate({
    recordChanges,
    toast,
    setImportLoading,
  });
  const { reactivateMutation, handleImportFile } = factoryWorkersImportAndReactivate;

  const openEdit = (w: FactoryWorkerRecord) => {
    setEditingWorker(w);
    setFormData(workerToForm(w));
  };

  return {
    ...rosterState,
    createCatMutation,
    updateCatMutation,
    deleteCatMutation,
    openNewCategory,
    openEditCategory,
    toggleCatWorker,
    handleSaveCategory,
    createMutation,
    updateMutation,
    reactivateMutation,
    handleImportFile,
    resetForm,
    openEdit,
  };
}
