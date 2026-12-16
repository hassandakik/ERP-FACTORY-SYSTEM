import { useDraftChanges } from "@/hooks/use-draft-changes";
import { useEscapeBack } from "@/hooks/use-escape-back";
// Extracted from ./PurchaseOrderEdit.tsx to keep that module under the source-size cap.
import { linkedLineAmount, sumLinkedAmounts } from "@shared/linkedPurchaseOrderAmounts";
import { searchAny } from "@shared/searchNormalization";
import { useCallback, useMemo } from "react";
import { focusScopedTestId } from "@/lib/scopedFocus";
import type { LineItem, StockItem } from "./types";
import { usePurchaseOrderEditData } from "./usePurchaseOrderEditData";

function useOrderEscape(data: ReturnType<typeof usePurchaseOrderEditData>) {
  const {
    showItemSidebar,
    setShowItemSidebar,
    isNew,
    po,
    poNumber,
    currency,
    status,
    items,
    freight,
    surcharge,
    fumigation,
    documentCharges,
    discount,
    otherCharges,
    freightPaidBy,
    freightOwnAccountId,
    freightParentAccountId,
    adjustmentReason,
    adjustmentReference,
    adjustmentConfirmed,
    freightCreditorSelection,
    freightCreditorConfirmed,
  } = data;
  useEscapeBack(showItemSidebar ? () => setShowItemSidebar(false) : null, { priority: "layer" });
  useDraftChanges(
    () => ({
      poNumber,
      currency,
      status,
      items,
      freight,
      surcharge,
      fumigation,
      documentCharges,
      discount,
      otherCharges,
      freightPaidBy,
      freightOwnAccountId,
      freightParentAccountId,
      adjustmentReason,
      adjustmentReference,
      adjustmentConfirmed,
      freightCreditorSelection,
      freightCreditorConfirmed,
    }),
    isNew || Boolean(po)
  );
}

function useOrderTotals(data: ReturnType<typeof usePurchaseOrderEditData>) {
  const { items, po, freight, surcharge, fumigation, documentCharges, discount, otherCharges } = data;
  const lineTotals = useMemo(
    () =>
      items.map((item) => {
        const original = po?.linkedEdit ? po.items.find((row) => row.id === item.id) : undefined;
        if (
          original?.lineTotal != null &&
          Number(original.quantity) === Number(item.quantity) &&
          Number(original.rate) === Number(item.rate)
        )
          return original.lineTotal;
        if (po?.linkedEdit) return linkedLineAmount(item.quantity, item.rate) ?? "0.00";
        const quantity = parseFloat(item.quantity) || 0;
        const rate = parseFloat(item.rate) || 0;
        return (quantity * rate).toFixed(2);
      }),
    [items, po]
  );

  const itemsTotal = useMemo(
    () =>
      po?.linkedEdit
        ? (sumLinkedAmounts(lineTotals) ?? "0.00")
        : lineTotals.reduce((sum, total) => sum + parseFloat(total), 0).toFixed(2),
    [lineTotals, po?.linkedEdit]
  );

  const chargesTotal = useMemo(() => {
    if (po?.linkedEdit)
      return (
        sumLinkedAmounts([
          freight || "0",
          surcharge || "0",
          fumigation || "0",
          documentCharges || "0",
          "-" + (discount || "0"),
          otherCharges || "0",
        ]) ?? "0.00"
      );
    const freightAmount = parseFloat(freight) || 0;
    const surchargeAmount = parseFloat(surcharge) || 0;
    const fumigationAmount = parseFloat(fumigation) || 0;
    const documentChargesAmount = parseFloat(documentCharges) || 0;
    const discountAmount = parseFloat(discount) || 0;
    const otherChargesAmount = parseFloat(otherCharges) || 0;
    return (
      freightAmount +
      surchargeAmount +
      fumigationAmount +
      documentChargesAmount -
      discountAmount +
      otherChargesAmount
    ).toFixed(2);
  }, [freight, surcharge, fumigation, documentCharges, discount, otherCharges, po?.linkedEdit]);

  const grandTotal = useMemo(
    () =>
      po?.linkedEdit
        ? (sumLinkedAmounts([itemsTotal, chargesTotal]) ?? "0.00")
        : (parseFloat(itemsTotal) + parseFloat(chargesTotal)).toFixed(2),
    [itemsTotal, chargesTotal, po?.linkedEdit]
  );
  return { lineTotals, itemsTotal, chargesTotal, grandTotal };
}

export function usePurchaseOrderEditState() {
  const purchaseOrderEditData = usePurchaseOrderEditData();
  useOrderEscape(purchaseOrderEditData);
  const {
    navigate,
    handleBack,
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
  const priceSymbol = currency === "ZMW" ? "K" : "$";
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
      toast({ title: "Validation Error", description: "PO Number is required", variant: "destructive" });
      return;
    }
    if (items.length === 0) {
      toast({ title: "Validation Error", description: "At least one line item is required", variant: "destructive" });
      return;
    }
    if (isFactory && freightPaidBy === "own" && parseFloat(freight) > 0 && !freightOwnAccountId) {
      toast({
        title: "Account Required",
        description: "Select an account for the freight payment.",
        variant: "destructive",
      });
      return;
    }
    if (freightPaidBy === "parent" && parseFloat(freight) > 0 && !freightParentAccountId) {
      toast({
        title: "Account Required",
        description: "Select a parent company account for the freight.",
        variant: "destructive",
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
    handleBack,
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
    priceSymbol,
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
