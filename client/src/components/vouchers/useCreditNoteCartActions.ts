import { errorToast } from "@/lib/errorToast";
// Extracted from ./useCreditNoteTabState.ts
import { searchAny } from "@shared/searchNormalization";
import type { ClientErrorLike } from "@/lib/clientError";
import { useCallback, useEffect, useMemo, type RefObject } from "react";
import { format } from "date-fns";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateLocationInventoryQueries } from "@/api/inventoryApi";
import { nextCreditNoteRowKey } from "./CreditNoteTabTypes";
import type { useCreditNoteFormState } from "./useCreditNoteFormState";
import { API } from "@/lib/api/endpoints";
import { vouchersText, vouchersText as t } from "@/i18n/catalog/vouchers";
import { expectedVersionField } from "@/lib/voucherEditVersion";
import { useSaveErrorText } from "@/hooks/use-save-error-text";

function useHighlightedItemInView(itemListRef: RefObject<HTMLElement | null>, highlightedIndex: number) {
  useEffect(() => {
    const list = itemListRef.current;
    if (!list) return;
    const highlighted = list.querySelector(`[data-index="${highlightedIndex}"]`) as HTMLElement | null;
    if (!highlighted) return;
    const itemTop = highlighted.offsetTop;
    const itemBottom = itemTop + highlighted.offsetHeight;
    const visibleTop = list.scrollTop;
    const visibleBottom = visibleTop + list.clientHeight;
    if (itemTop < visibleTop) list.scrollTop = itemTop;
    else if (itemBottom > visibleBottom) list.scrollTop = itemBottom - list.clientHeight;
  }, [highlightedIndex, itemListRef]);
}

export function useCreditNoteCartActions({
  locationInventory,
  allStockItems,
  searchTerm,
  setHighlightedIndex,
  selectedLocationId,
  itemListRef,
  highlightedIndex,
  toast,
  editingVoucherId,
  form,
  setItems,
  setItemQuantity,
  setRefundRate,
  setSearchTerm,
  setIsEditMode,
  setEditingVoucherId,
  itemQuantity,
  refundRate,
  noteCurrency,
  noteRate,
  locations,
  searchInputRef,
}: Pick<
  ReturnType<typeof useCreditNoteFormState>,
  | "locationInventory"
  | "allStockItems"
  | "searchTerm"
  | "setHighlightedIndex"
  | "selectedLocationId"
  | "itemListRef"
  | "highlightedIndex"
  | "toast"
  | "editingVoucherId"
  | "form"
  | "setItems"
  | "setItemQuantity"
  | "setRefundRate"
  | "setSearchTerm"
  | "setIsEditMode"
  | "setEditingVoucherId"
  | "itemQuantity"
  | "refundRate"
  | "noteCurrency"
  | "noteRate"
  | "locations"
  | "searchInputRef"
>) {
  const inventoryMap = useMemo(() => {
    const map = new Map<number, { quantity: number; rate: number }>();
    for (const inv of locationInventory) {
      map.set(inv.stockItemId, {
        quantity: parseFloat(inv.quantity || "0"),
        rate: parseFloat(inv.averageRate || "0"),
      });
    }
    return map;
  }, [locationInventory]);

  const itemsWithStock = useMemo(() => {
    return allStockItems.map((item) => {
      const inv = inventoryMap.get(item.id);
      return {
        ...item,
        stockQty: inv?.quantity || 0,
        avgRate: inv?.rate || 0,
      };
    });
  }, [allStockItems, inventoryMap]);

  const filteredItems = useMemo(() => {
    if (searchTerm.length === 0) return itemsWithStock;
    return itemsWithStock.filter((item) => searchAny(searchTerm, item.name, item.code));
  }, [itemsWithStock, searchTerm]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [searchTerm, selectedLocationId, setHighlightedIndex]);

  useHighlightedItemInView(itemListRef, highlightedIndex);

  const createCreditNoteMutation = useMutation({
    mutationFn: async (data: {
      noteType: string;
      voucherDate: string;
      cashAccountId: number;
      cashAccountType: string;
      description: string;
      currency?: string;
      exchangeRate?: string;
      items: Array<{
        stockItemId: number;
        locationId: number;
        quantity: string;
        refundRate: string;
        originalCurrencyRate?: string;
        inventoryCost: string;
      }>;
    }) => {
      const response = await apiRequest("POST", "/api/credit-notes", data);
      return response.json();
    },
    onSuccess: (data) => {
      toast({ title: t("vouchers.created"), description: data.message || t("vouchers.creditDebitNote") });
      resetForm();
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      invalidateLocationInventoryQueries(selectedLocationId);
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast(errorToast(t("vouchers.saveFailed"), error.message || t("vouchers.failedCreateCredit")));
    },
  });

  const saveErrorText = useSaveErrorText();
  const updateCreditNoteMutation = useMutation({
    mutationFn: async (data: {
      voucherDate: string;
      cashAccountId: number;
      cashAccountType: string;
      description: string;
      items: Array<{
        stockItemId: number;
        locationId: number;
        quantity: string;
        refundRate: string;
        inventoryCost: string;
      }>;
    }) => {
      const response = await apiRequest("PATCH", `/api/credit-notes/${editingVoucherId}`, {
        ...data,
        ...expectedVersionField(editingVoucherId),
      });
      return response.json();
    },
    onSuccess: (data) => {
      toast({ title: t("vouchers.updated"), description: data.message || t("vouchers.creditDebitNoteUpdated") });
      resetForm();
      window.history.pushState({}, "", "/vouchers?tab=credit-note");
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      invalidateLocationInventoryQueries(selectedLocationId);
      void queryClient.invalidateQueries({ queryKey: [`/api/credit-notes/${editingVoucherId}`] });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast(errorToast(t("vouchers.updateFailed"), saveErrorText(error, t("vouchers.failedUpdateCredit"))));
    },
  });

  const resetForm = () => {
    form.reset({
      noteType: "Credit Note",
      voucherDate: format(new Date(), "yyyy-MM-dd"),
      cashAccountType: "",
      cashAccountId: 0,
      cashAccountName: "",
      description: "",
    });
    setItems([]);
    setItemQuantity("1");
    setRefundRate("");
    setSearchTerm("");
    setIsEditMode(false);
    setEditingVoucherId(null);
  };

  const addItemToCart = useCallback(
    (item: (typeof itemsWithStock)[0]) => {
      if (!selectedLocationId) {
        toast(errorToast(vouchersText("vouchers.noLocationSelected"), vouchersText("vouchers.pleaseSelectLocation")));
        return;
      }
      const qty = parseFloat(itemQuantity);
      const rate =
        parseFloat(refundRate) || (noteCurrency === "ZMW" && noteRate ? item.avgRate * noteRate : item.avgRate);
      if (isNaN(qty) || qty <= 0) {
        toast(errorToast(vouchersText("vouchers.invalidQuantity"), vouchersText("vouchers.pleaseEnterValid")));
        return;
      }
      const location = locations.find((candidate) => candidate.id === selectedLocationId);
      if (!location) return;
      setItems((previous) => [
        ...previous,
        {
          rowKey: nextCreditNoteRowKey(`item-${item.id}-${selectedLocationId}`),
          stockItemId: item.id,
          stockItemName: item.name,
          locationId: selectedLocationId,
          locationName: location.name,
          quantity: qty.toString(),
          refundRate: rate.toFixed(2),
          inventoryCost: item.avgRate.toFixed(2),
          uom: item.uom,
        },
      ]);
      setItemQuantity("1");
      setRefundRate("");
      searchInputRef.current?.focus();
    },
    [
      itemQuantity,
      locations,
      refundRate,
      selectedLocationId,
      toast,
      noteCurrency,
      noteRate,
      setItems,
      setItemQuantity,
      setRefundRate,
      searchInputRef,
    ]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Ctrl/⌘+Enter is the shared voucher Save shortcut, not "add the highlighted item".
      if (filteredItems.length === 0 || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable);
      if (isEditable && target !== searchInputRef.current) return;

      handleArrowNavigation();

      function handleArrowNavigation() {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setHighlightedIndex((previous) => (previous < filteredItems.length - 1 ? previous + 1 : 0));
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          setHighlightedIndex((previous) => (previous > 0 ? previous - 1 : filteredItems.length - 1));
        } else if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          const selectedItem = filteredItems[highlightedIndex];
          if (selectedItem) addItemToCart(selectedItem);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [addItemToCart, filteredItems, highlightedIndex, setHighlightedIndex, searchInputRef]);
  return { filteredItems, createCreditNoteMutation, updateCreditNoteMutation, resetForm, addItemToCart };
}
