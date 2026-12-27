// State and requests for the Manage Grades and Manage Categories dialogs. Each hook returns
// `open` for the Manage menu and the props its dialog renders from.
import { useState } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { API } from "@/lib/api/endpoints";
import { STOCK_ITEMS_PATHS } from "@/lib/api/stockItemsReads";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { StockCategory, StockGrade } from "./types";
import { stockItemsText, stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

function invalidate(key: string, withItemLists = false) {
  void queryClient.invalidateQueries({ queryKey: [key] });
  if (!withItemLists) return;
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
}

export function useManageGradesDialog(stockGrades: StockGrade[]) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const [manageGradesOpen, setManageGradesOpen] = useState(false);
  const [newGradeName, setNewGradeName] = useState("");
  const [editingGradeId, setEditingGradeId] = useState<number | null>(null);
  const [editingGradeName, setEditingGradeName] = useState("");

  const createGradeMutation = useSaveAction({
    mutationFn: async (name: string) => apiRequest("POST", STOCK_ITEMS_PATHS.stockGrades, { name }),
    success: stockItemsText("stock-items.gradeCreated"),
    onSaved: () => {
      invalidate(STOCK_ITEMS_PATHS.stockGrades);
      setNewGradeName("");
    },
    errorTitle: t("stock-items.saveFailed"),
  });
  const updateGradeMutation = useSaveAction({
    mutationFn: async ({ id, name }: { id: number; name: string }) =>
      apiRequest("PATCH", STOCK_ITEMS_PATHS.stockGrade(id), { name }),
    success: stockItemsText("stock-items.gradeUpdated"),
    onSaved: () => {
      invalidate(STOCK_ITEMS_PATHS.stockGrades);
      setEditingGradeId(null);
      setEditingGradeName("");
    },
    errorTitle: t("stock-items.updateFailed2"),
  });
  const deleteGradeMutation = useSaveAction({
    mutationFn: async (id: number) => apiRequest("DELETE", STOCK_ITEMS_PATHS.stockGrade(id)),
    success: stockItemsText("stock-items.gradeDeleted"),
    onSaved: () => {
      invalidate(STOCK_ITEMS_PATHS.stockGrades, true);
    },
    errorTitle: t("stock-items.deleteFailed2"),
  });

  return {
    open: () => {
      setNewGradeName("");
      setEditingGradeId(null);
      setManageGradesOpen(true);
    },
    dialogProps: {
      manageGradesOpen,
      setManageGradesOpen,
      stockGrades,
      editingGradeId,
      editingGradeName,
      setEditingGradeName,
      updateGradeMutation,
      setEditingGradeId,
      deleteGradeMutation,
      newGradeName,
      setNewGradeName,
      createGradeMutation,
    },
  };
}

export function useManageCategoriesDialog(stockCategories: StockCategory[]) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");

  const createCategoryMutation = useSaveAction({
    mutationFn: async (name: string) => apiRequest("POST", STOCK_ITEMS_PATHS.stockCategories, { name }),
    success: stockItemsText("stock-items.categoryCreated"),
    onSaved: () => {
      invalidate(STOCK_ITEMS_PATHS.stockCategories);
      setNewCategoryName("");
    },
    errorTitle: t("stock-items.saveFailed"),
  });
  const updateCategoryMutation = useSaveAction({
    mutationFn: async ({ id, name }: { id: number; name: string }) =>
      apiRequest("PATCH", STOCK_ITEMS_PATHS.stockCategory(id), { name }),
    success: stockItemsText("stock-items.categoryUpdated"),
    onSaved: () => {
      invalidate(STOCK_ITEMS_PATHS.stockCategories);
      setEditingCategoryId(null);
      setEditingCategoryName("");
    },
    errorTitle: t("stock-items.updateFailed2"),
  });
  const deleteCategoryMutation = useSaveAction({
    mutationFn: async (id: number) => apiRequest("DELETE", STOCK_ITEMS_PATHS.stockCategory(id)),
    success: stockItemsText("stock-items.categoryDeleted"),
    onSaved: () => {
      invalidate(STOCK_ITEMS_PATHS.stockCategories, true);
    },
    errorTitle: t("stock-items.deleteFailed2"),
  });

  return {
    open: () => {
      setNewCategoryName("");
      setEditingCategoryId(null);
      setManageCategoriesOpen(true);
    },
    dialogProps: {
      manageCategoriesOpen,
      setManageCategoriesOpen,
      stockCategories,
      editingCategoryId,
      editingCategoryName,
      setEditingCategoryName,
      updateCategoryMutation,
      setEditingCategoryId,
      deleteCategoryMutation,
      newCategoryName,
      setNewCategoryName,
      createCategoryMutation,
    },
  };
}
