import type { ClientErrorLike } from "@/lib/clientError";
import { useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { queryClient } from "@/lib/queryClient";
import { exportFileName } from "@/lib/exportFile";
import { parseDateLocal } from "@/components/vouchers/PrintTemplate";
import type { StockAdjustmentFormData, StockAdjustmentFormProps } from "../stockadjustmentform/types";
import { useStockAdjustmentFormData } from "./useStockAdjustmentFormData";
import { useStockAdjustmentItemPicker } from "./useStockAdjustmentItemPicker";
import { useStockAdjustmentItemFilter } from "./useStockAdjustmentItemFilter";
import { API } from "@/lib/api/endpoints";

// Save sends only the valid lines: a negative consumption quantity would otherwise be negated into stock added.
export function useStockAdjustmentFormModel({ voucherIdToEdit }: StockAdjustmentFormProps) {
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
        const quantity = parseFloat(item.quantity || "0");
        const type: StockAdjustmentFormData["entries"][number]["type"] = quantity < 0 ? "CONSUME" : "PRODUCE";
        const absQuantity = Math.abs(quantity).toString();
        return {
          type,
          stockItemId: item.stockItemId || 0,
          stockItemCode: stockItem?.code || "",
          stockItemName: stockItem?.name || "",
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

  const stockAdjustmentMutation = useMutation({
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
    onSuccess: () => {
      const isEditMode = !!voucherIdToEdit;
      toast({
        title: "Saved",
        description: `Production/Consumption voucher ${isEditMode ? "updated" : "created"} successfully`,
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
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: "Save failed",
        description: error.message || `Failed to ${voucherIdToEdit ? "update" : "create"} stock adjustment`,
        variant: "destructive",
      });
    },
  });

  const handleExportProductionConsumptionVoucher = async (detailed: boolean) => {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    const formData = stockAdjustmentForm.getValues();
    const voucherDate = formData.voucherDate
      ? format(formData.voucherDate, "yyyy-MM-dd")
      : format(new Date(), "yyyy-MM-dd");
    const validEntries = formData.entries.filter((e) => e.stockItemId > 0 && parseFloat(e.quantity) > 0);
    if (validEntries.length === 0) {
      toast({
        title: "No data to export",
        description: "Add at least one entry before exporting.",
        variant: "destructive",
      });
      return;
    }
    const locationName = locations.find((l) => l.id === formData.locationId)?.name || "";
    if (detailed) {
      const exportData = validEntries.map((entry) => ({
        "Entry Type": entry.type?.toUpperCase() === "CONSUME" ? "Consumption" : "Production",
        Date: voucherDate,
        Location: locationName,
        "Item Code": entry.stockItemCode || "",
        "Item Name": entry.stockItemName || "",
        Quantity: parseFloat(entry.quantity).toFixed(2),
        Rate: parseFloat(entry.rate || "0").toFixed(2),
        Amount: (parseFloat(entry.quantity) * parseFloat(entry.rate || "0")).toFixed(2),
        Notes: formData.notes || "",
        Optional: formData.optional ? "Yes" : "No",
      }));
      const worksheet = utils.json_to_sheet(exportData);
      const workbook = utils.book_new();
      utils.book_append_sheet(workbook, worksheet, "Production-Consumption Detailed");
      const fileName = exportFileName("production consumption detailed", "xlsx", { date: voucherDate });
      await writeFile(workbook, fileName);
      toast({ title: "Export successful", description: `Downloaded ${fileName} with ${validEntries.length} items.` });
    } else {
      const consumeTotal = validEntries
        .filter((e) => e.type?.toUpperCase() === "CONSUME")
        .reduce((sum: number, e) => sum + parseFloat(e.quantity) * parseFloat(e.rate || "0"), 0);
      const produceTotal = validEntries
        .filter((e) => e.type?.toUpperCase() === "PRODUCE")
        .reduce((sum: number, e) => sum + parseFloat(e.quantity) * parseFloat(e.rate || "0"), 0);
      const exportData = [
        {
          "Voucher Type": "Production/Consumption",
          Date: voucherDate,
          Location: locationName,
          "Consumption Total": consumeTotal.toFixed(2),
          "Production Total": produceTotal.toFixed(2),
          "Number of Items": validEntries.length,
          Notes: formData.notes || "",
          Optional: formData.optional ? "Yes" : "No",
        },
      ];
      const worksheet = utils.json_to_sheet(exportData);
      const workbook = utils.book_new();
      utils.book_append_sheet(workbook, worksheet, "Production-Consumption Summary");
      const fileName = exportFileName("production consumption summary", "xlsx", { date: voucherDate });
      await writeFile(workbook, fileName);
      toast({ title: "Export successful", description: `Downloaded ${fileName}.` });
    }
  };

  const onStockAdjustmentSubmit = async (data: StockAdjustmentFormData) => {
    const validEntries = data.entries.filter((e) => e.stockItemId > 0 && parseFloat(e.quantity) > 0);
    if (validEntries.length === 0) {
      toast({ title: "Validation Error", description: "Please add at least one valid entry", variant: "destructive" });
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
