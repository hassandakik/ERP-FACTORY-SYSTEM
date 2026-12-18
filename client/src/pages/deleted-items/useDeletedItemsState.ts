// Extracted from ./DeletedItems.tsx to keep that module under the source-size cap.
import { defined } from "@shared/defined";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import { useDateFormat } from "@/contexts/DateFormatContext";
import {
  BookOpen,
  Boxes,
  Building2,
  ClipboardList,
  Container,
  FileText,
  FlaskConical,
  FolderTree,
  Layers,
  type LucideIcon,
  MapPin,
  Package,
  Package2,
  Receipt,
  ShoppingCart,
  Truck,
  User,
  Users,
} from "lucide-react";
import type { DeletedItem, DeletedItemsResponse } from "./useDeletedItemsStateModel";
import { API } from "@/lib/api/endpoints";
export { typeLabels } from "./useDeletedItemsStateModel";

export const typeIcons: Record<string, LucideIcon> = {
  location: MapPin,
  stockItem: Package,
  stockGroup: FolderTree,
  ledgerAccount: BookOpen,
  employee: Users,
  customer: User,
  supplier: Truck,
  bankAccount: Building2,
  voucher: FileText,
  orphanedPosSale: Receipt,
  factoryCategory: FolderTree,
  factoryBaleProduct: Package2,
  factoryContainer: Container,
  factoryRawStock: Boxes,
  factoryRawMaterialAdjustment: ClipboardList,
  factoryMixBatch: FlaskConical,
  factoryBale: Layers,
  customerProforma: FileText,
  customerOrder: ShoppingCart,
};

export function useDeletedItemsState() {
  const { toast } = useToast();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const { formatDisplayDate } = useDateFormat();
  const [filterType, setFilterType] = useState<string>("all");
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    action: "restore" | "delete";
    item: DeletedItem | null;
  }>({ open: false, action: "restore", item: null });
  const [detailItem, setDetailItem] = useState<DeletedItem | null>(null);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false);

  const { data, isLoading, error } = useQuery<DeletedItemsResponse>({
    queryKey: ["/api/deleted-items"],
  });

  // Fetch journal entries for the selected voucher (to show accounts + descriptions)
  const { data: voucherEntries = [], isLoading: entriesLoading } = useQuery<
    { id?: number; accountName?: string; description?: string; debitAmount?: string; creditAmount?: string }[]
  >({
    queryKey: [API.vouchers.root.path, detailItem?.id, "view-entries"],
    queryFn: async () => {
      try {
        const res = await apiRequest("GET", `/api/vouchers/${defined(detailItem, "deleted item").id}/view-entries`);
        return res.json();
      } catch {
        return [];
      }
    },
    enabled: !!detailItem && detailItem.type === "voucher",
  });

  const restoreMutation = useMutation({
    mutationFn: async ({ type, id }: { type: string; id: number }) => {
      return modeApiRequest("POST", `/api/deleted-items/${type}/${id}/restore`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/deleted-items"] });
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockGroups.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.employees.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.customers.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.suppliers.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.bankAccounts.list.path] });
      toast({
        title: "Item Restored",
        description: "The item has been restored successfully.",
      });
      setConfirmDialog({ open: false, action: "restore", item: null });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: "Restore failed",
        description: error.message || "Failed to restore item",
        variant: "destructive",
      });
    },
  });

  const permanentDeleteMutation = usePermanentDeleteMutation(modeApiRequest, toast, setConfirmDialog);

  const bulkDeleteMutation = useMutation({
    mutationFn: async (itemsToDelete: { type: string; id: number }[]) => {
      await Promise.all(
        itemsToDelete.map(({ type, id }) => modeApiRequest("DELETE", `/api/deleted-items/${type}/${id}/permanent`))
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/deleted-items"] });
      setSelectedItems(new Set());
      setShowBulkDeleteDialog(false);
      toast({
        title: "Permanently Deleted",
        description: "All selected items have been permanently removed.",
        variant: "destructive",
      });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: "Delete failed",
        description: error.message || "Failed to delete some items",
        variant: "destructive",
      });
    },
  });

  const itemKey = (item: DeletedItem) => `${item.type}-${item.id}`;

  const toggleItem = (item: DeletedItem) => {
    setSelectedItems((prev) => {
      const next = new Set(prev);
      const key = itemKey(item);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = (currentItems: DeletedItem[]) => {
    const allKeys = currentItems.map(itemKey);
    const allSelected = allKeys.every((k) => selectedItems.has(k));
    if (allSelected) {
      setSelectedItems((prev) => {
        const next = new Set(prev);
        allKeys.forEach((k) => next.delete(k));
        return next;
      });
    } else {
      setSelectedItems((prev) => {
        const next = new Set(prev);
        allKeys.forEach((k) => next.add(k));
        return next;
      });
    }
  };

  const getAllItems = (): DeletedItem[] => {
    if (!data) return [];
    const allItems = [
      ...data.locations,
      ...data.stockItems,
      ...data.stockGroups,
      ...data.ledgerAccounts,
      ...data.employees,
      ...data.customers,
      ...data.suppliers,
      ...data.bankAccounts,
      ...(data.vouchers || []),
      ...(data.orphanedPosSales || []),
      ...(data.factoryCategories || []),
      ...(data.factoryBaleProducts || []),
      ...(data.factoryContainers || []),
      ...(data.factoryRawStock || []),
      ...(data.factoryRawMaterialAdjustments || []),
      ...(data.factoryMixBatches || []),
      ...(data.factoryBales || []),
      ...(data.customerProformas || []),
      ...(data.customerOrders || []),
    ];
    if (filterType === "all") return allItems;
    return allItems.filter((item) => item.type === filterType);
  };

  const items = getAllItems();

  const handleRestore = (item: DeletedItem) => {
    setConfirmDialog({ open: true, action: "restore", item });
  };

  const handlePermanentDelete = (item: DeletedItem) => {
    setConfirmDialog({ open: true, action: "delete", item });
  };

  const confirmAction = () => {
    if (!confirmDialog.item) return;
    if (confirmDialog.action === "restore") {
      restoreMutation.mutate({
        type: confirmDialog.item.type,
        id: confirmDialog.item.id,
      });
    } else {
      permanentDeleteMutation.mutate({
        type: confirmDialog.item.type,
        id: confirmDialog.item.id,
      });
    }
  };
  return {
    bulkDeleteMutation,
    confirmAction,
    confirmDialog,
    data,
    detailItem,
    entriesLoading,
    error,
    filterType,
    formatDisplayDate,
    handlePermanentDelete,
    handleRestore,
    isLoading,
    itemKey,
    items,
    permanentDeleteMutation,
    restoreMutation,
    selectedItems,
    setConfirmDialog,
    setDetailItem,
    setFilterType,
    setSelectedItems,
    setShowBulkDeleteDialog,
    showBulkDeleteDialog,
    toggleAll,
    toggleItem,
    voucherEntries,
  };
}

function usePermanentDeleteMutation(
  modeApiRequest: import("../../lib/factoryApiHelpers").RequestDelegate,
  toast: ReturnType<typeof useToast>["toast"],
  setConfirmDialog: React.Dispatch<
    React.SetStateAction<{ open: boolean; action: "restore" | "delete"; item: DeletedItem | null }>
  >
) {
  return useMutation({
    mutationFn: async ({ type, id }: { type: string; id: number }) => {
      return modeApiRequest("DELETE", `/api/deleted-items/${type}/${id}/permanent`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/deleted-items"] });
      toast({
        title: "Permanently Deleted",
        description: "The item has been permanently removed.",
        variant: "destructive",
      });
      setConfirmDialog({ open: false, action: "delete", item: null });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: "Delete failed",
        description: error.message || "Failed to permanently delete item",
        variant: "destructive",
      });
    },
  });
}
