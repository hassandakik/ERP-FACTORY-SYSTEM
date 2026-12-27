import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect } from "react";
import { format } from "date-fns";
import { queryClient } from "@/lib/queryClient";
import { parseDateLocal } from "@/components/vouchers/PrintTemplate";
import type { StockAdjustmentFormData, StockAdjustmentFormProps } from "../stockadjustmentform/types";
import { useStockAdjustmentFormData } from "./useStockAdjustmentFormData";
import { useStockAdjustmentItemPicker } from "./useStockAdjustmentItemPicker";
import { useStockAdjustmentItemFilter } from "./useStockAdjustmentItemFilter";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { exportStockAdjustment } from "./exportStockAdjustment";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

// Save sends only the valid lines: a negative consumption quantity would otherwise be negated into stock added.
export function useStockAdjustmentFormModel({ voucherIdToEdit }: StockAdjustmentFormProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const adjustmentFormData = useStockAdjustmentFormData(voucherIdToEdit);
  const {
    toast,
    modeApiRequest,
    modePrefix,
    formatAmount,
    setLocation,
    hydratedVoucherIdRef,
    stockItems,
    locations,
    voucherToEdit,
    stockAdjustmentToEdit,
    stockAdjustmentForm,
    adjustmentFields,
    appendAdjustment,
    removeAdjustment,
  } = adjustmentFormData;

  const itemPicker = useStockAdjustmentItemPicker({ stockAdjustmentForm });
  const {
    adjustmentEntries,
    adjustmentLocationId,
    consumptionTotal,
    productionTotal,
    displayAdjustmentTotal,
    locationInventory,
    adjustmentSearchTerm,
    setAdjustmentSearchTerm,
    adjustmentHighlightedIndex,
    setAdjustmentHighlightedIndex,
    activeAdjustmentRow,
    setActiveAdjustmentRow,
    showAdjustmentSidebar,
    setShowAdjustmentSidebar,
  } = itemPicker;
  const itemFilter = useStockAdjustmentItemFilter({
    stockItems,
    locationInventory,
    adjustmentSearchTerm,
    showAdjustmentSidebar,
    adjustmentHighlightedIndex,
  });
  const { adjustmentFocusIdRef, adjustmentSidebarRef, adjustmentItemsWithInventory, filteredAdjustmentItems } =
    itemFilter;

  useEffect(() => {
    if (stockAdjustmentToEdit && stockAdjustmentToEdit.items && voucherToEdit && stockItems.length > 0) {
      if (hydratedVoucherIdRef.current === voucherIdToEdit) return;
      const formEntries = stockAdjustmentToEdit.items.map((item) => {
        const stockItem = stockItems.find((s) => s.id === item.stockItemId);
        const named = voucherToEdit.adjustmentData?.items?.find((line) => line.stockItemId === item.stockItemId);
        const quantity = parseFloat(item.quantity || "0");
        const type: StockAdjustmentFormData["entries"][number]["type"] = quantity < 0 ? "CONSUME" : "PRODUCE";
        const absQuantity = Math.abs(quantity).toString();
        return {
          type,
          stockItemId: item.stockItemId || 0,
          stockItemCode: stockItem?.code || named?.stockItemCode || "",
          stockItemName: stockItem?.name || named?.stockItemName || "",
          quantity: absQuantity,
          rate: item.rate || "0",
        };
      });
      stockAdjustmentForm.reset({
        voucherDate: voucherToEdit ? parseDateLocal(voucherToEdit.voucherDate) : new Date(),
        locationId: stockAdjustmentToEdit.locationId || 0,
        entries:
          formEntries.length > 0
            ? formEntries
            : [
                {
                  type: "PRODUCE",
                  stockItemId: 0,
                  stockItemCode: "",
                  stockItemName: "",
                  quantity: "",
                  rate: "",
                },
              ],
        notes: stockAdjustmentToEdit.notes || "",
        optional: voucherToEdit?.optional || false,
      });
      hydratedVoucherIdRef.current = voucherIdToEdit;
    }
  }, [stockAdjustmentToEdit, voucherToEdit, stockItems, stockAdjustmentForm, hydratedVoucherIdRef, voucherIdToEdit]);

  const stockAdjustmentMutation = useSaveAction({
    mutationFn: async (data: StockAdjustmentFormData) => {
      const isEditMode = !!voucherIdToEdit;
      const hasConsumption = data.entries.some((e) => e.type === "CONSUME");
      const hasProduction = data.entries.some((e) => e.type === "PRODUCE");
      const adjustmentType = hasConsumption && hasProduction ? "Mixed" : hasProduction ? "Production" : "Consumption";
      const items = data.entries.map((entry) => ({
        stockItemId: entry.stockItemId,
        quantity: entry.type === "CONSUME" ? (-parseFloat(entry.quantity)).toString() : entry.quantity,
        rate: entry.rate,
      }));
      const localConsumptionTotal = data.entries
        .filter((e) => e.type === "CONSUME")
        .reduce((s, e) => s + parseFloat(e.quantity || "0") * parseFloat(e.rate || "0"), 0);
      const localProductionTotal = data.entries
        .filter((e) => e.type === "PRODUCE")
        .reduce((s, e) => s + parseFloat(e.quantity || "0") * parseFloat(e.rate || "0"), 0);
      const totalAmount =
        adjustmentType === "Mixed"
          ? localProductionTotal - localConsumptionTotal
          : localConsumptionTotal + localProductionTotal;

      if (isEditMode) {
        const voucherRes = await modeApiRequest("PATCH", `/api/vouchers/${voucherIdToEdit}`, {
          voucherDate: format(data.voucherDate, "yyyy-MM-dd"),
          description: `Stock ${adjustmentType.toLowerCase()} at ${locations.find((l) => l.id === data.locationId)?.name}`,
          totalAmount: totalAmount.toString(),
          optional: data.optional,
        });
        if (stockAdjustmentToEdit?.id) {
          await modeApiRequest("PUT", `/api/stock-adjustments/${stockAdjustmentToEdit.id}`, {
            locationId: data.locationId,
            adjustmentType,
            notes: data.notes || "",
            items,
          });
        }
        return await voucherRes.json();
      }

      // The server creates the voucher and its adjustment in one transaction
      // (the generic voucher route refuses stock voucher types).
      const adjustmentRes = await modeApiRequest("POST", "/api/stock-adjustments", {
        voucher: {
          voucherNumber: `${adjustmentType.toUpperCase()}-${Date.now()}`,
          voucherDate: format(data.voucherDate, "yyyy-MM-dd"),
          description: `Stock ${adjustmentType.toLowerCase()} at ${locations.find((l) => l.id === data.locationId)?.name}`,
          optional: data.optional,
        },
        locationId: data.locationId,
        adjustmentType,
        notes: data.notes || "",
        items,
      });
      const created = await adjustmentRes.json();
      return created.voucher;
    },
    onSaved: () => {
      const isEditMode = !!voucherIdToEdit;
      toast({
        title: t("vouchers.saved"),
        description: t(isEditMode ? "vouchers.productionVoucherUpdated" : "vouchers.productionVoucherCreated"),
      });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stock-adjustments"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/net-profit"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics-period-expenses"] });
      if (isEditMode) {
        setLocation(`${modePrefix}/daybook`);
      } else {
        stockAdjustmentForm.reset({
          voucherDate: new Date(),
          locationId: 0,
          entries: [{ type: "PRODUCE", stockItemId: 0, stockItemCode: "", stockItemName: "", quantity: "", rate: "" }],
          notes: "",
        });
      }
    },
    errorTitle: t("vouchers.saveFailed"),
    errorFallback: t(voucherIdToEdit ? "vouchers.updateAdjustmentFailed" : "vouchers.createAdjustmentFailed"),
  });

  const handleExportProductionConsumptionVoucher = (detailed: boolean) =>
    exportStockAdjustment({ detailed, formData: stockAdjustmentForm.getValues(), locations, toast });

  const onStockAdjustmentSubmit = async (data: StockAdjustmentFormData) => {
    const validEntries = data.entries.filter((e) => e.stockItemId > 0 && parseFloat(e.quantity) > 0);
    if (validEntries.length === 0) {
      toast({
        title: t("vouchers.validationError"),
        description: t("vouchers.pleaseAddAtLeast"),
        variant: "destructive",
      });
      return;
    }
    stockAdjustmentMutation.mutate({ ...data, entries: validEntries });
  };

  return {
    voucherIdToEdit,
    locations,
    stockAdjustmentForm,
    adjustmentFields,
    appendAdjustment,
    removeAdjustment,
    adjustmentEntries,
    adjustmentLocationId,
    consumptionTotal,
    productionTotal,
    displayAdjustmentTotal,
    adjustmentSearchTerm,
    setAdjustmentSearchTerm,
    adjustmentHighlightedIndex,
    setAdjustmentHighlightedIndex,
    activeAdjustmentRow,
    setActiveAdjustmentRow,
    showAdjustmentSidebar,
    setShowAdjustmentSidebar,
    adjustmentFocusIdRef,
    adjustmentSidebarRef,
    adjustmentItemsWithInventory,
    filteredAdjustmentItems,
    stockAdjustmentMutation,
    handleExportProductionConsumptionVoucher,
    onStockAdjustmentSubmit,
    formatAmount,
  };
}

export type StockAdjustmentFormModel = ReturnType<typeof useStockAdjustmentFormModel>;
