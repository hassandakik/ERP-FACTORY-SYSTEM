// Extracted from ./useStockTransferOrderProcessing.ts
import { formatQuantity } from "@/lib/format";
import type { OrderItem } from "../stocktransferorder/types";
import { exportStockTransferOrderWorkbook } from "./exportStockTransferOrderWorkbook";
import { useMobileOrderItemAdder } from "./useMobileOrderItemAdder";
import { useStockTransferOrderQueries } from "./useStockTransferOrderQueries";
import { transferOrderErrors } from "./transferOrderErrors";
import { useStockTransferOrderSelection } from "./useStockTransferOrderSelection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog, stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

export function useStockTransferOrderItemActions({
  destinationLocationId,
  locations,
  mobileQty,
  mobileSelectedItemId,
  mobileSourceLocationId,
  orderItems,
  pickerQuantity,
  quantityPicker,
  selectedCompany,
  setMobileQty,
  setMobileSelectedItemId,
  setMobileSheetOpen,
  setOrderItems,
  setQuantityPicker,
  setValidationErrors,
  sortOrderItems,
  stockItems,
  summaryData,
  toast,
  transferDate,
}: Pick<
  Pick<
    Awaited<ReturnType<typeof useStockTransferOrderQueries>> &
      Awaited<ReturnType<typeof useStockTransferOrderSelection>>,
    | "destinationLocationId"
    | "editVoucherId"
    | "existingTransfer"
    | "existingVoucher"
    | "locations"
    | "mobileQty"
    | "mobileSelectedItemId"
    | "mobileSourceLocationId"
    | "navigate"
    | "orderItems"
    | "pickerQuantity"
    | "quantityPicker"
    | "selectedCompany"
    | "setAutosaveStatus"
    | "setMobileQty"
    | "setMobileSelectedItemId"
    | "setMobileSheetOpen"
    | "setOrderItems"
    | "setQuantityPicker"
    | "setValidationErrors"
    | "sortOrderItems"
    | "stockItems"
    | "summaryData"
    | "toast"
    | "transferDate"
  >,
  | "destinationLocationId"
  | "locations"
  | "mobileQty"
  | "mobileSelectedItemId"
  | "mobileSourceLocationId"
  | "orderItems"
  | "pickerQuantity"
  | "quantityPicker"
  | "selectedCompany"
  | "setMobileQty"
  | "setMobileSelectedItemId"
  | "setMobileSheetOpen"
  | "setOrderItems"
  | "setQuantityPicker"
  | "setValidationErrors"
  | "sortOrderItems"
  | "stockItems"
  | "summaryData"
  | "toast"
  | "transferDate"
>) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const handleAddToOrder = async () => {
    const quantity = parseFloat(pickerQuantity);
    if (isNaN(quantity) || quantity === 0) {
      toast({
        title: t("stock-transfer-order.invalidQuantity"),
        description: t("stock-transfer-order.pleaseEnterANon"),
        variant: "destructive",
      });
      return;
    }

    const { stockItem, locationId, locationName, availableQty } = quantityPicker;
    if (!stockItem) return;

    const existingIndex = orderItems.findIndex(
      (item) => item.stockItemId === stockItem.id && item.sourceLocationId === locationId
    );
    const currentAllocated = existingIndex >= 0 ? orderItems[existingIndex].quantity : 0;
    const totalAfterAdd = currentAllocated + quantity;

    const refusal = quantityRefusal(quantity, currentAllocated, availableQty);
    if (refusal) {
      toast({ ...refusal, variant: "destructive" });
      return;
    }

    let updatedItems: OrderItem[];
    if (existingIndex >= 0) {
      updatedItems = [...orderItems];
      updatedItems[existingIndex] = { ...updatedItems[existingIndex], quantity: totalAfterAdd };
    } else {
      const locationData = stockItem.locationData[locationId];
      updatedItems = [
        ...orderItems,
        {
          stockItemId: stockItem.id,
          stockItemName: stockItem.name,
          stockItemCode: stockItem.code,
          uom: stockItem.uom,
          sourceLocationId: locationId,
          sourceLocationName: locationName,
          quantity,
          availableQty,
          rate: locationData?.rate || 0,
        },
      ];
    }

    setOrderItems(sortOrderItems(updatedItems));
    setQuantityPicker({ ...quantityPicker, open: false });
    toast({
      title: t("stock-transfer-order.addedToOrder"),
      description: t("stock-transfer-order.ofAdded", {
        quantity: formatQuantity(quantity, 0),
        uom: stockItem.uom,
        name: stockItem.name,
      }),
    });
  };

  const removeFromOrder = async (index: number) => {
    setOrderItems(orderItems.filter((_, itemIndex) => itemIndex !== index));
  };

  const handleMobileAddItem = useMobileOrderItemAdder({
    mobileSelectedItemId,
    mobileSourceLocationId,
    mobileQty,
    stockItems,
    locations,
    summaryData,
    orderItems,
    setOrderItems,
    setMobileQty,
    setMobileSelectedItemId,
    setMobileSheetOpen,
  });

  const validateOrder = () => transferOrderErrors(orderItems, destinationLocationId);

  const handleValidate = async () => {
    const errors = validateOrder();
    setValidationErrors(errors);
    toast(
      errors.length === 0
        ? {
            title: stockTransferOrderText("stock-transfer-order.validationPassed"),
            description: t("stock-transfer-order.orderIsReadyTo"),
          }
        : {
            title: t("stock-transfer-order.validationFailed"),
            description: t("stock-transfer-order.foundIssueSThat", { count: String(errors.length) }),
            variant: "destructive",
          }
    );
  };

  const handleExportOrder = async (includeCost: boolean) => {
    if (orderItems.length === 0) {
      toast({
        title: t("stock-transfer-order.noDataToExport"),
        description: t("stock-transfer-order.addItemsToThe"),
        variant: "destructive",
      });
      return;
    }

    const result = await exportStockTransferOrderWorkbook({
      orderItems,
      locations,
      destinationLocationId,
      transferDate,
      companyName: selectedCompany?.name || "ETS",
      includeCost,
    });
    toast({
      title: t("stock-transfer-order.exportSuccessful"),
      description: t("stock-transfer-order.downloadedWithItems", {
        fileName: result.fileName,
        itemCount: result.itemCount,
      }),
    });
  };
  return { handleAddToOrder, removeFromOrder, handleMobileAddItem, validateOrder, handleValidate, handleExportOrder };
}

/** Why this quantity cannot join the order, or null when it can. */
function quantityRefusal(quantity: number, currentAllocated: number, availableQty: number) {
  const totalAfterAdd = currentAllocated + quantity;
  if (totalAfterAdd < 0)
    return {
      title: stockTransferOrderText("stock-transfer-order.invalidQuantity"),
      description: stockTransferOrderText("stock-transfer-order.cannotReduceBelow0", {
        currentAllocated: formatQuantity(currentAllocated, 0),
      }),
    };
  if (quantity > 0 && totalAfterAdd > availableQty)
    return {
      title: stockTransferOrderText("stock-transfer-order.exceedsAvailableStock2"),
      description: stockTransferOrderText("stock-transfer-order.youCanOnlyAdd", {
        value: formatQuantity(availableQty - currentAllocated, 0),
        availableQty: formatQuantity(availableQty, 0),
        currentAllocated: formatQuantity(currentAllocated, 0),
      }),
    };
  return null;
}
