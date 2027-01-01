// Extracted from ./PurchaseOrderEdit.tsx
import { searchAny } from "@shared/searchNormalization";
import { useCallback, useMemo } from "react";
import { focusScopedTestId } from "@/lib/scopedFocus";
import type { LineItem, StockItem } from "./types";
import { usePurchaseOrderEditData } from "./usePurchaseOrderEditData";
import { useOrderEscape, useOrderTotals } from "./useOrderTotals";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog, purchaseordereditText } from "@/i18n/catalog/purchaseorderedit";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";

/** Order amounts in the order's own currency: "$5.5", "K250". */
const priceTextIn = (currency: "ZMW" | "USD") => (amount: string) =>
  formatMoneyDisplay(amount, { currency, minimumFractionDigits: 0 });

/** The freight payment needs an account. */
const freightAccountMissing = () => ({
  title: purchaseordereditText("purchaseorderedit.accountRequired"),
  description: purchaseordereditText("purchaseorderedit.selectAnAccountFor"),
  variant: "destructive" as const,
});

/** The order needs a line. */
const linesMissing = () => ({
  title: purchaseordereditText("purchaseorderedit.validationError"),
  description: purchaseordereditText("purchaseorderedit.atLeastOneLine"),
  variant: "destructive" as const,
});

/** The order needs a number. */
const poNumberMissing = () => ({
  title: purchaseordereditText("purchaseorderedit.validationError"),
  description: purchaseordereditText("purchaseorderedit.poNumberIsRequired"),
  variant: "destructive" as const,
});

export function usePurchaseOrderEditState() {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  const purchaseOrderEditData = usePurchaseOrderEditData();
  useOrderEscape(purchaseOrderEditData);
  const {
    navigate,
    toast,
    isFactory,
    poNumber,
    setPoNumber,
    currency,
    setCurrency,
    status,
    setStatus,
    items,
    setItems,
    freight,
    setFreight,
    surcharge,
    setSurcharge,
    fumigation,
    setFumigation,
    documentCharges,
    setDocumentCharges,
    discount,
    setDiscount,
    otherCharges,
    setOtherCharges,
    freightPaidBy,
    setFreightPaidBy,
    freightOwnAccountId,
    setFreightOwnAccountId,
    freightParentAccountId,
    setFreightParentAccountId,
    showItemSidebar,
    setShowItemSidebar,
    activeRow,
    setActiveRow,
    searchTerm,
    setSearchTerm,
    highlightedIndex,
    setHighlightedIndex,
    sidebarTop,
    setSidebarTop,
    focusIdRef,
    sidebarRef,
    containerRef,
    stockItems,
    po,
    isLoading,
    error,
    ledgerAccounts,
    parentFreightAccounts,
    isNew,
    refetchNextPo,
    isFetchingNextPo,
    updateMutation,
    syncParentJvMutation,
  } = purchaseOrderEditData;

  const handleAddItem = useCallback(() => {
    setItems((previous) => [...previous, { stockItemId: null, itemName: "", quantity: "1", rate: "0" }]);
  }, [setItems]);

  const handleRemoveItem = useCallback(
    (index: number) => {
      setItems((previous) => previous.filter((_, itemIndex) => itemIndex !== index));
    },
    [setItems]
  );

  const handleItemChange = useCallback(
    (index: number, field: keyof LineItem, value: string | number | null, stockItem?: StockItem) => {
      setItems((previous) => {
        const nextItems = [...previous];
        const existingItem = nextItems[index];
        if (field === "stockItemId") {
          const numericId = typeof value === "string" ? parseInt(value, 10) : value;
          const foundItem = stockItem || stockItems?.find((candidate) => candidate.id === numericId);
          if (foundItem) {
            nextItems[index] = { ...existingItem, stockItemId: foundItem.id, itemName: foundItem.name };
          } else {
            nextItems[index] = {
              ...existingItem,
              stockItemId: typeof numericId === "number" && !isNaN(numericId) ? numericId : existingItem.stockItemId,
            };
          }
        } else {
          nextItems[index] = { ...existingItem, [field]: value };
        }
        return nextItems;
      });
    },
    [stockItems, setItems]
  );

  const { lineTotals, itemsTotal, chargesTotal, grandTotal } = useOrderTotals(purchaseOrderEditData);
  const totalQuantity = useMemo(() => items.reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0), [items]);

  const stockItemsList = useMemo(() => (stockItems || []) as StockItem[], [stockItems]);
  const filteredStockItems = useMemo(() => {
    if (!searchTerm.trim()) return stockItemsList.slice(0, 100);
    return stockItemsList.filter((item) => searchAny(searchTerm, item.name, item.code)).slice(0, 100);
  }, [stockItemsList, searchTerm]);
  // Barcode-imported lines keep an empty itemName; show the stock item's name
  // without changing the saved value (linked-line guards compare it exactly).
  const stockNameById = useMemo(() => new Map(stockItemsList.map((item) => [item.id, item.name])), [stockItemsList]);
  const itemDisplayName = useCallback(
    (item: { itemName?: string | null; stockItemId: number | null }) =>
      item.itemName?.trim() || (item.stockItemId != null ? stockNameById.get(item.stockItemId) : undefined) || "",
    [stockNameById]
  );

  const handleSelectItem = useCallback(
    (stockItem: StockItem) => {
      if (activeRow === null) return;
      const rowIndex = activeRow;
      handleItemChange(rowIndex, "stockItemId", stockItem.id, stockItem);
      setShowItemSidebar(false);
      setSearchTerm("");
      setActiveRow(null);
      focusScopedTestId(`input-quantity-${rowIndex}`, {
        select: true,
        delay: 50,
        anchor: containerRef.current,
      });
    },
    [activeRow, handleItemChange, setShowItemSidebar, setActiveRow, setSearchTerm, containerRef]
  );

  const handleSave = () => {
    if (!poNumber.trim()) {
      toast(poNumberMissing());
      return;
    }
    if (items.length === 0) {
      toast(linesMissing());
      return;
    }
    if (isFactory && freightPaidBy === "own" && parseFloat(freight) > 0 && !freightOwnAccountId) {
      toast(freightAccountMissing());
      return;
    }
    if (freightPaidBy === "parent" && parseFloat(freight) > 0 && !freightParentAccountId) {
      toast({
        title: t("purchaseorderedit.accountRequired"),
        description: t("purchaseorderedit.selectAParentCompany"),
        variant: "destructive" as const,
      });
      return;
    }

    updateMutation.mutate({
      poNumber,
      currency,
      status,
      items: items.map((item) => ({
        id: item.id,
        stockItemId: item.stockItemId,
        itemName: item.itemName,
        quantity: item.quantity,
        rate: item.rate,
      })),
      freight,
      surcharge,
      fumigation,
      documentCharges,
      discount,
      otherCharges,
      freightPaidBy,
      freightOwnAccountId: freightPaidBy === "own" ? freightOwnAccountId : null,
      freightParentAccountId: freightPaidBy === "parent" ? freightParentAccountId : null,
    });
  };
  return {
    resetOrder: purchaseOrderEditData.resetOrder,
    freightCreditorSelection: purchaseOrderEditData.freightCreditorSelection,
    setFreightCreditorSelection: purchaseOrderEditData.setFreightCreditorSelection,
    freightCreditorConfirmed: purchaseOrderEditData.freightCreditorConfirmed,
    setFreightCreditorConfirmed: purchaseOrderEditData.setFreightCreditorConfirmed,
    adjustmentReason: purchaseOrderEditData.adjustmentReason,
    setAdjustmentReason: purchaseOrderEditData.setAdjustmentReason,
    adjustmentReference: purchaseOrderEditData.adjustmentReference,
    setAdjustmentReference: purchaseOrderEditData.setAdjustmentReference,
    adjustmentConfirmed: purchaseOrderEditData.adjustmentConfirmed,
    setAdjustmentConfirmed: purchaseOrderEditData.setAdjustmentConfirmed,
    activeRow,
    chargesTotal,
    containerRef,
    currency,
    discount,
    documentCharges,
    error,
    filteredStockItems,
    itemDisplayName,
    focusIdRef,
    freight,
    freightOwnAccountId,
    freightPaidBy,
    freightParentAccountId,
    fumigation,
    grandTotal,
    handleAddItem,
    handleItemChange,
    handleRemoveItem,
    handleSave,
    handleSelectItem,
    highlightedIndex,
    isFactory,
    isFetchingNextPo,
    isLoading,
    isNew,
    items,
    itemsTotal,
    ledgerAccounts,
    lineTotals,
    navigate,
    otherCharges,
    parentFreightAccounts,
    po,
    poNumber,
    priceText: priceTextIn(currency === "ZMW" ? "ZMW" : "USD"),
    refetchNextPo,
    searchTerm,
    setActiveRow,
    setCurrency,
    setDiscount,
    setDocumentCharges,
    setFreight,
    setFreightOwnAccountId,
    setFreightPaidBy,
    setFreightParentAccountId,
    setFumigation,
    setHighlightedIndex,
    setOtherCharges,
    setPoNumber,
    setSearchTerm,
    setShowItemSidebar,
    setSidebarTop,
    setStatus,
    setSurcharge,
    showItemSidebar,
    sidebarRef,
    sidebarTop,
    status,
    surcharge,
    syncParentJvMutation,
    totalQuantity,
    updateMutation,
  };
}
