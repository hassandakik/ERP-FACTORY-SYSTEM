// Extracted from ./StockItemEditDialog.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { stockItemEditPayload, stockItemRequiredTextError } from "@/lib/stockItemEditPayload";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

export interface StockItemEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stockItemId: number | null;
}

interface StockItem {
  id: number;
  code: string;
  name: string;
  barcode: string | null;
  uom: string;
  stockGroupId: number | null;
  sellingPrice: string;
  active: boolean;
}

interface StockGroup {
  id: number;
  code: string;
  name: string;
}

export function useStockItemEditDialogState({
  open,
  onOpenChange,
  stockItemId,
}: Pick<StockItemEditDialogProps, "open" | "onOpenChange" | "stockItemId">) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { toast } = useToast();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [barcode, setBarcode] = useState("");
  const [uom, setUom] = useState("");
  const [stockGroupId, setStockGroupId] = useState<number | null>(null);
  const [sellingPrice, setSellingPrice] = useState("");
  const [active, setActive] = useState(true);

  // Fetch the item itself: the default query function fetches queryKey[0] only, so the id is in the URL.
  const { data: stockItem, isLoading } = useQuery<StockItem>({
    queryKey: [`/api/stock-items/${stockItemId}`],
    enabled: open && !!stockItemId,
  });

  // Fetch stock groups
  const { data: stockGroups = [] } = useQuery<StockGroup[]>({
    queryKey: [API.stockGroups.list.path],
    enabled: open,
  });

  // Initialize form when stock item data loads
  useEffect(() => {
    if (stockItem) {
      setCode(stockItem.code);
      setName(stockItem.name);
      setBarcode(stockItem.barcode || "");
      setUom(stockItem.uom);
      setStockGroupId(stockItem.stockGroupId);
      setSellingPrice(stockItem.sellingPrice);
      setActive(stockItem.active);
    }
  }, [stockItem]);

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: async (data: Partial<StockItem>) => {
      return await apiRequest("PATCH", `/api/stock-items/${stockItemId}`, data);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      void queryClient.invalidateQueries({ queryKey: [`/api/stock-items/${stockItemId}`] });
      void queryClient.invalidateQueries({ queryKey: ["/api/pos/stock-items"] });
      toast({ title: t("stock-items.stockItemUpdated"), description: t("stock-items.stockItemUpdatedSuccessfully") });
      onOpenChange(false);
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({
        title: t("stock-items.updateFailed"),
        description: error.message || t("stock-items.failedUpdateStock"),
        variant: "destructive",
      });
    },
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("DELETE", `/api/stock-items/${stockItemId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      toast({ title: t("stock-items.stockItemDeleted"), description: t("stock-items.stockItemDeletedSuccessfully") });
      setShowDeleteDialog(false);
      onOpenChange(false);
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({
        title: t("stock-items.deleteFailed"),
        description: error.message || t("stock-items.failedDeleteStock"),
        variant: "destructive",
      });
      setShowDeleteDialog(false);
    },
  });

  const handleSave = () => {
    const description = stockItemRequiredTextError(code, name, uom);
    if (description) {
      toast({ title: t("stock-items.validationError"), description, variant: "destructive" });
      return;
    }
    if (!stockGroupId) {
      toast({
        title: t("stock-items.validationError"),
        description: t("stock-items.stockGroupRequired"),
        variant: "destructive",
      });
      return;
    }

    if (!stockItem) return;
    updateMutation.mutate(
      stockItemEditPayload(stockItem, {
        code: code.trim(),
        name: name.trim(),
        barcode: barcode.trim() || null,
        uom: uom.trim(),
        stockGroupId,
        sellingPrice,
        active,
      })
    );
  };

  const handleDelete = () => {
    deleteMutation.mutate();
  };
  return {
    setShowDeleteDialog,
    showDeleteDialog,
    code,
    setCode,
    name,
    setName,
    barcode,
    setBarcode,
    uom,
    setUom,
    stockGroupId,
    setStockGroupId,
    sellingPrice,
    setSellingPrice,
    active,
    setActive,
    isLoading,
    stockItem,
    stockGroups,
    updateMutation,
    deleteMutation,
    handleSave,
    handleDelete,
  };
}
