// Extracted from ./useFactoryWorkersRosterModel.ts
import type { FactoryWorkerCategory } from "@shared/schema";
import type { useFactoryWorkersRosterState } from "./useFactoryWorkersRosterState";
import type { useFactoryWorkersCategoryMutations } from "./useFactoryWorkersCategoryMutations";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";

export function useFactoryWorkersCategoryEditor({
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
}: Pick<
  ReturnType<typeof useFactoryWorkersRosterState>,
  | "setEditingCategory"
  | "setCatName"
  | "setCatWorkerIds"
  | "setCategoryDialogOpen"
  | "catName"
  | "toast"
  | "workers"
  | "catWorkerIds"
  | "editingCategory"
> &
  Pick<ReturnType<typeof useFactoryWorkersCategoryMutations>, "updateCatMutation" | "createCatMutation">) {
  const openNewCategory = () => {
    setEditingCategory(null);
    setCatName("");
    setCatWorkerIds([]);
    setCategoryDialogOpen(true);
  };

  const openEditCategory = (cat: FactoryWorkerCategory) => {
    setEditingCategory(cat);
    setCatName(cat.name);
    setCatWorkerIds(Array.isArray(cat.workerIds) ? (cat.workerIds as number[]) : []);
    setCategoryDialogOpen(true);
  };

  const toggleCatWorker = (id: number) => {
    setCatWorkerIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSaveCategory = () => {
    if (!catName.trim()) {
      toast({ title: factoryStaffText("factory-staff.nameIsRequired"), variant: "destructive" });
      return;
    }
    // Only keep active workers' IDs
    const activeIds = (workers ?? []).filter((w) => w.active).map((w) => w.id);
    const filteredIds = catWorkerIds.filter((id) => activeIds.includes(id));
    if (editingCategory) {
      updateCatMutation.mutate({ id: editingCategory.id, name: catName.trim(), workerIds: filteredIds });
    } else {
      createCatMutation.mutate({ name: catName.trim(), workerIds: filteredIds });
    }
  };
  return { openNewCategory, openEditCategory, toggleCatWorker, handleSaveCategory };
}
