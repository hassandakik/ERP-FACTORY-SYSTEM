// Extracted from ./CreditNoteTab.tsx to keep that module under the source-size cap.
import { type CreditNoteFormData, type CreditNoteTabProps } from "./CreditNoteTabTypes";
import { useCreditNoteFormState } from "./useCreditNoteFormState";
import { useCreditNoteCartActions } from "./useCreditNoteCartActions";
import { vouchersText as t } from "@/i18n/catalog/vouchers";

export function useCreditNoteTabState({ allAccounts, editVoucherId }: CreditNoteTabProps) {
  const creditNoteFormState = useCreditNoteFormState(editVoucherId);
  const {
    toast,
    items,
    setItems,
    selectedLocationId,
    setSelectedLocationId,
    searchTerm,
    setSearchTerm,
    highlightedIndex,
    setHighlightedIndex,
    itemQuantity,
    setItemQuantity,
    refundRate,
    setRefundRate,
    isEditMode,
    setIsEditMode,
    editingVoucherId,
    setEditingVoucherId,
    itemListRef,
    searchInputRef,
    form,
    locations,
    allStockItems,
    locationInventory,
    editLoading,
    noteCurrency,
    noteRate,
  } = creditNoteFormState;

  const creditNoteCartActions = useCreditNoteCartActions({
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
  });
  const { filteredItems, createCreditNoteMutation, updateCreditNoteMutation, resetForm, addItemToCart } =
    creditNoteCartActions;

  const removeItem = (index: number) => setItems((previous) => previous.filter((_, itemIndex) => itemIndex !== index));
  const updateItemInventoryCost = (index: number, newCost: string) =>
    setItems((previous) =>
      previous.map((item, itemIndex) => (itemIndex === index ? { ...item, inventoryCost: newCost } : item))
    );

  const totalRefund = items.reduce((sum, item) => sum + parseFloat(item.quantity) * parseFloat(item.refundRate), 0);
  const totalInventoryValue = items.reduce(
    (sum, item) => sum + parseFloat(item.quantity) * parseFloat(item.inventoryCost),
    0
  );
  // Inventory cost remains USD even while the refund price is entered in K.
  const totalRefundUsd = noteCurrency === "ZMW" ? (noteRate ? totalRefund / noteRate : 0) : totalRefund;

  const onSubmit = (values: CreditNoteFormData) => {
    if (noteCurrency === "ZMW" && (!noteRate || !Number.isFinite(noteRate) || noteRate <= 0)) {
      toast({
        title: t("vouchers.usdZmwRateRequired"),
        description: t("vouchers.setApprovedExchange"),
        variant: "destructive",
      });
      return;
    }
    if (items.length === 0) {
      toast({ title: t("vouchers.noItems"), description: t("vouchers.pleaseAddLeastOne"), variant: "destructive" });
      return;
    }
    const payload = {
      voucherDate: values.voucherDate,
      cashAccountId: values.cashAccountId,
      cashAccountType: values.cashAccountType,
      description: values.description || "",
      currency: noteCurrency,
      exchangeRate: noteCurrency === "ZMW" && noteRate ? String(noteRate) : undefined,
      items: items.map((item) => ({
        stockItemId: item.stockItemId,
        locationId: item.locationId,
        quantity: item.quantity,
        refundRate:
          noteCurrency === "ZMW" && noteRate ? (Number(item.refundRate) / noteRate).toFixed(6) : item.refundRate,
        originalCurrencyRate: noteCurrency === "ZMW" ? item.refundRate : undefined,
        inventoryCost: item.inventoryCost,
      })),
    };
    if (isEditMode && editingVoucherId) updateCreditNoteMutation.mutate(payload);
    else createCreditNoteMutation.mutate({ ...payload, noteType: values.noteType });
  };

  const noteType = form.watch("noteType");
  const cashAccountId = form.watch("cashAccountId");
  const cashAccountType = form.watch("cashAccountType");
  const cashAccountName = form.watch("cashAccountName");
  const isPending = createCreditNoteMutation.isPending || updateCreditNoteMutation.isPending;
  return {
    addItemToCart,
    allAccounts,
    cashAccountId,
    cashAccountName,
    cashAccountType,
    editLoading,
    filteredItems,
    form,
    highlightedIndex,
    isEditMode,
    isPending,
    itemListRef,
    itemQuantity,
    items,
    locations,
    noteCurrency,
    noteType,
    onSubmit,
    refundRate,
    removeItem,
    resetForm,
    searchInputRef,
    searchTerm,
    selectedLocationId,
    setHighlightedIndex,
    setItemQuantity,
    setRefundRate,
    setSearchTerm,
    setSelectedLocationId,
    totalInventoryValue,
    totalRefund,
    totalRefundUsd,
    updateItemInventoryCost,
  };
}
