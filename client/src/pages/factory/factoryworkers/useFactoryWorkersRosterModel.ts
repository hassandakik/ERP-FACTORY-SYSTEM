// Extracted from ./useFactoryWorkersModel.tsx: roster filters, queries and worker state for the Factory Workers page.
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { emptyForm } from "./utils";
import type { FactoryWorkerRecord } from "./useFactoryWorkersModel";
import { isHandledGlobally, getErrorMessage } from "./factoryWorkerErrors";
import { useFactoryWorkersRosterState } from "./useFactoryWorkersRosterState";
import { useFactoryWorkersCategoryMutations } from "./useFactoryWorkersCategoryMutations";
import { useFactoryWorkersCategoryEditor } from "./useFactoryWorkersCategoryEditor";
import { useFactoryWorkersImportAndReactivate } from "./useFactoryWorkersImportAndReactivate";
import { API } from "@/lib/api/endpoints";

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
  toast,
  recordChanges,
  setCreateOpen,
  setEditingWorker,
  resetForm,
}: Pick<RosterState, "toast" | "recordChanges" | "setCreateOpen" | "setEditingWorker"> & { resetForm: () => void }) {
  const createMutation = useMutation({
    mutationFn: async (data: WorkerForm) => {
      const res = await factoryApiRequest("POST", API.factory.workers.path, { ...data });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Worker added" });
      resetForm();
      setCreateOpen(false);
    },
    onError: (err: Error) => {
      if (isHandledGlobally(err)) return;
      toast({ title: "Save failed", description: getErrorMessage(err), variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: WorkerForm }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("PATCH", `/api/factory/workers/${id}`, { ...data });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed");
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-categories"] });
      toast({ title: "Worker updated" });
      resetForm();
      setEditingWorker(null);
    },
    onError: (err: Error) => {
      if (isHandledGlobally(err)) return;
      toast({ title: "Update failed", description: getErrorMessage(err), variant: "destructive" });
    },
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
    toast,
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
    toast,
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
