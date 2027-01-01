// Extracted from ./StockItemEditDialog.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { useState, useEffect } from "react";
import { z } from "zod";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { stockItemEditPayload } from "@/lib/stockItemEditPayload";
import { missingStockItemText } from "@/lib/stockItemRequiredText";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { refreshGroups } from "@/lib/refreshGroups";
import { isHandledGlobally } from "@/lib/saveErrorToast";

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

const stockItemEditSchema = z.object({
  code: z.string(),
  name: z.string(),
  barcode: z.string(),
  uom: z.string(),
  stockGroupId: z.string(),
  sellingPrice: z.string(),
  active: z.boolean(),
});

export type StockItemEditValues = z.infer<typeof stockItemEditSchema>;

/** What the form starts from: the saved item, or empty while it is loading. */
export function editValues(item: StockItem | undefined): StockItemEditValues {
  return {
    code: item?.code ?? "",
    name: item?.name ?? "",
    barcode: item?.barcode || "",
    uom: item?.uom ?? "",
    stockGroupId: item?.stockGroupId?.toString() ?? "",
    sellingPrice: item?.sellingPrice ?? "",
    active: item?.active ?? true,
  };
}

export function useStockItemEditDialogState({
  open,
  onOpenChange,
  stockItemId,
}: Pick<StockItemEditDialogProps, "open" | "onOpenChange" | "stockItemId">) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { toast } = useToast();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  // Fetch the item itself: the default query function fetches queryKey[0] only, so the id is in the URL.
  const { data: stockItem, isLoading } = useQuery<StockItem>({
    queryKey: [`/api/stock-items/${stockItemId}`],
    enabled: open && !!stockItemId,
  });

  const form = useFormDialogForm(stockItemEditSchema, editValues(undefined));

  // Fetch stock groups
  const { data: stockGroups = [] } = useQuery<StockGroup[]>({
    queryKey: [API.stockGroups.list.path],
    enabled: open,
  });

  // Initialize form when stock item data loads
  useEffect(() => {
    if (stockItem) form.reset(editValues(stockItem));
  }, [stockItem, form]);

  // Update mutation
  const updateMutation = useSaveAction({
    mutationFn: async (data: Partial<StockItem>) => {
      return await apiRequest("PATCH", `/api/stock-items/${stockItemId}`, data);
    },
    invalidate: [...refreshGroups.stockItems, [`/api/stock-items/${stockItemId}`], ["/api/pos/stock-items"]],
    success: { title: t("stock-items.stockItemUpdated"), description: t("stock-items.stockItemUpdatedSuccessfully") },
    onSaved: () => onOpenChange(false),
    errorTitle: t("stock-items.updateFailed"),
    errorFallback: t("stock-items.failedUpdateStock"),
  });

  // Delete mutation
  const deleteMutation = useSaveAction({
    mutationFn: async () => {
      return await apiRequest("DELETE", `/api/stock-items/${stockItemId}`);
    },
    invalidate: refreshGroups.stockItems,
    success: { title: t("stock-items.stockItemDeleted"), description: t("stock-items.stockItemDeletedSuccessfully") },
    onSaved: () => {
      setShowDeleteDialog(false);
      onOpenChange(false);
    },
    errorTitle: t("stock-items.deleteFailed"),
    errorFallback: t("stock-items.failedDeleteStock"),
    onFailed: (error) => {
      if (isHandledGlobally(error)) return;
      setShowDeleteDialog(false);
    },
  });

  const handleSave = async (values: StockItemEditValues) => {
    const { code, name, barcode, uom, sellingPrice, active } = values;
    const stockGroupId = values.stockGroupId ? parseInt(values.stockGroupId) : null;
    const description = missingStockItemText(code, name, uom);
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
    await updateMutation.mutateAsync(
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
    form,
    isLoading,
    stockItem,
    stockGroups,
    updateMutation,
    deleteMutation,
    handleSave,
    handleDelete,
  };
}
