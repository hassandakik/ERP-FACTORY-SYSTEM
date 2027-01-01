// Extracted from ./ProductionRawStockHelpers.tsx
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

interface SupplierCategory {
  id: number;
  name: string;
  displayOrder: number;
}

export function useSupplierCategoriesData(open: { open: boolean; onClose: () => void }["open"]) {
  const { t } = useModuleTranslation(factoryRawCatalog);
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

  const createMutation = useSaveAction({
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
    invalidate: [["/api/factory/supplier-categories"]],
    onSaved: () => {
      setNewCatName("");
    },
    errorTitle: t("factory-raw.saveFailed"),
  });

  const renameMutation = useSaveAction({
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
    invalidate: [["/api/factory/supplier-categories"], [API.factory.rawStock.path]],
    onSaved: () => setEditingId(null),
    errorTitle: t("factory-raw.updateFailed"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return deleteRequest(id);
    },
    invalidate: [["/api/factory/supplier-categories"], [API.factory.suppliers.path], [API.factory.rawStock.path]],
    onSaved: () => setDeletingId(null),
    errorTitle: t("factory-raw.deleteFailed"),
  });

  const assignMutation = useSaveAction({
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
    invalidate: [[API.factory.suppliers.path], [API.factory.rawStock.path]],
    errorTitle: t("factory-raw.updateFailed"),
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

async function deleteRequest(id: number) {
  const res = await fetch(`/api/factory/supplier-categories/${id}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) throw new Error((await res.json()).message);
  return res.json();
}
