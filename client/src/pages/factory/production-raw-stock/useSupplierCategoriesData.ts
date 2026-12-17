// Extracted from ./ProductionRawStockHelpers.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { API } from "@/lib/api/endpoints";

interface SupplierCategory {
  id: number;
  name: string;
  displayOrder: number;
}

export function useSupplierCategoriesData(open: { open: boolean; onClose: () => void }["open"]) {
  const { toast } = useToast();
  const [newCatName, setNewCatName] = useState("");
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateCategory = recordChanges.canCreate("POST", "/api/factory/supplier-categories");

  const { data: categories = [] } = useQuery<SupplierCategory[]>({
    queryKey: ["/api/factory/supplier-categories"],
    enabled: open,
  });

  const { data: fullSuppliers = [] } = useQuery<{ id: number; name: string; supplierCategoryId?: number | null }[]>({
    queryKey: [API.factory.suppliers.path],
    enabled: open,
  });

  const createMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch("/api/factory/supplier-categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: name.trim() }),
      });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: () => {
      setNewCatName("");
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/supplier-categories"] });
    },
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const renameMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await fetch(`/api/factory/supplier-categories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: name.trim() }),
      });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: () => {
      setEditingId(null);
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/supplier-categories"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
    },
    onError: (e: ClientErrorLike) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await fetch(`/api/factory/supplier-categories/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: () => {
      setDeletingId(null);
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/supplier-categories"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
    },
    onError: (e: ClientErrorLike) => toast({ title: "Delete failed", description: e.message, variant: "destructive" }),
  });

  const assignMutation = useMutation({
    mutationFn: async ({ supplierId, categoryId }: { supplierId: number; categoryId: number | null }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await fetch(`/api/factory/suppliers/${supplierId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ supplierCategoryId: categoryId }),
      });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
    },
    onError: (e: ClientErrorLike) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });
  return {
    newCatName,
    setNewCatName,
    wrapAdminAction,
    AdminDialog,
    editingId,
    setEditingId,
    editingName,
    setEditingName,
    deletingId,
    setDeletingId,
    recordChanges,
    canCreateCategory,
    categories,
    fullSuppliers,
    createMutation,
    renameMutation,
    deleteMutation,
    assignMutation,
  };
}
