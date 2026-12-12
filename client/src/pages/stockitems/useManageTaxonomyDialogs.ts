// State and requests for the Manage Grades and Manage Categories dialogs. Each hook returns
// `open` for the Manage menu and the props its dialog renders from.
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { STOCK_ITEMS_PATHS } from "@/lib/api/stockItemsReads";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { StockCategory, StockGrade } from "./types";

type Toast = ReturnType<typeof useToast>["toast"];

function failureToast(toast: Toast, title: string) {
  return (error: Error) => {
    if (error._handledGlobally) return;
    toast({ title, description: error.message, variant: "destructive" });
  };
}

function invalidate(key: string, withItemLists = false) {
  void queryClient.invalidateQueries({ queryKey: [key] });
  if (!withItemLists) return;
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
}

export function useManageGradesDialog(stockGrades: StockGrade[]) {
  const { toast } = useToast();
  const [manageGradesOpen, setManageGradesOpen] = useState(false);
  const [newGradeName, setNewGradeName] = useState("");
  const [editingGradeId, setEditingGradeId] = useState<number | null>(null);
  const [editingGradeName, setEditingGradeName] = useState("");

  const createGradeMutation = useMutation({
    mutationFn: async (name: string) => apiRequest("POST", STOCK_ITEMS_PATHS.stockGrades, { name }),
    onSuccess: () => {
      invalidate(STOCK_ITEMS_PATHS.stockGrades);
      setNewGradeName("");
      toast({ title: "Grade created" });
    },
    onError: failureToast(toast, "Save failed"),
  });
  const updateGradeMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) =>
      apiRequest("PATCH", STOCK_ITEMS_PATHS.stockGrade(id), { name }),
    onSuccess: () => {
      invalidate(STOCK_ITEMS_PATHS.stockGrades);
      setEditingGradeId(null);
      setEditingGradeName("");
      toast({ title: "Grade updated" });
    },
    onError: failureToast(toast, "Update failed"),
  });
  const deleteGradeMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", STOCK_ITEMS_PATHS.stockGrade(id)),
    onSuccess: () => {
      invalidate(STOCK_ITEMS_PATHS.stockGrades, true);
      toast({ title: "Grade deleted" });
    },
    onError: failureToast(toast, "Delete failed"),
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
  const { toast } = useToast();
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");

  const createCategoryMutation = useMutation({
    mutationFn: async (name: string) => apiRequest("POST", STOCK_ITEMS_PATHS.stockCategories, { name }),
    onSuccess: () => {
      invalidate(STOCK_ITEMS_PATHS.stockCategories);
      setNewCategoryName("");
      toast({ title: "Category created" });
    },
    onError: failureToast(toast, "Save failed"),
  });
  const updateCategoryMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) =>
      apiRequest("PATCH", STOCK_ITEMS_PATHS.stockCategory(id), { name }),
    onSuccess: () => {
      invalidate(STOCK_ITEMS_PATHS.stockCategories);
      setEditingCategoryId(null);
      setEditingCategoryName("");
      toast({ title: "Category updated" });
    },
    onError: failureToast(toast, "Update failed"),
  });
  const deleteCategoryMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", STOCK_ITEMS_PATHS.stockCategory(id)),
    onSuccess: () => {
      invalidate(STOCK_ITEMS_PATHS.stockCategories, true);
      toast({ title: "Category deleted" });
    },
    onError: failureToast(toast, "Delete failed"),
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
