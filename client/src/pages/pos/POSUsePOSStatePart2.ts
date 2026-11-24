// Extracted from ./POS.tsx to keep that module under the source-size cap.
import { useEffect, useMemo } from "react";
import { usePosWhatsApp } from "./hooks/usePosWhatsApp";
import { usePosMutations } from "./hooks/usePosMutations";
import { usePosAutosave } from "./hooks/usePosAutosave";
import { usePosEditVoucherHydration } from "./usePosEditVoucherHydration";
import { formatDisplayAmount, getPosKeyboardHighlightedIndex, getPosPickerInventory } from "./utils/posCalculations";
import { usePOSStatePart2Handlers } from "./POSUsePOSStatePart2Handlers";
import type { UsePOSStatePart2Args } from "./POSUsePOSStatePart2Types";

export function usePOSStatePart2(args: UsePOSStatePart2Args) {
  const {
    activeCurrency,
    activeLocation,
    allLedgerAccounts,
    allLocations,
    authUser,
    autoSaveInProgressRef,
    autoSaveStateRef,
    clientSaleIdRef,
    currentDraftId,
    drafts,
    editVoucher,
    editVoucherId,
    editVoucherViewEntries,
    goldenCoastPhase6,
    goldenCoastReadiness,
    goldenCoastReadinessLoading,
    highlightedIndex,
    inventory,
    isCreditSale,
    isSpCompany,
    lastSavedFingerprintRef,
    notes,
    paymentAccountId,
    paymentAccountType,
    pendingAutoSend,
    pendingStockSend,
    posAssignedLocations,
    posSelectedLocation,
    posUser,
    posWritesDisabled,
    refetchDrafts,
    rows,
    savedSale,
    searchTerm,
    selectedCustomerId,
    selectedLocation,
    setCurrentDraftId,
    setInvoiceWaStatus,
    setIsCreditSale,
    setLastAutosaved,
    setNotes,
    setPaymentAccountId,
    setPaymentAccountType,
    setPosSelectedLocation,
    setPendingAutoSend,
    setPendingStockSend,
    setRows,
    setSaleDate,
    setSaleJustCompleted,
    setSavedSale,
    setSelectedCustomerId,
    setSelectedLocation,
    setSendingInvoiceWhatsApp,
    setSendingWhatsApp,
    setShowPrintDialog,
    setStockWaStatus,
    toast,
  } = args;
  // Auto-attach to today's draft
  useEffect(() => {
    if (currentDraftId !== null) return;
    if (!Array.isArray(drafts) || drafts.length === 0) return;
    const todayUTC = new Date().toISOString().slice(0, 10);
    const todayDraft = drafts.find((d) => {
      const rawDate = d.updatedAt || d.createdAt;
      if (!rawDate) return false;
      const dateObj = new Date(rawDate);
      if (isNaN(dateObj.getTime())) return false;
      return dateObj.toISOString().slice(0, 10) === todayUTC;
    });
    if (todayDraft) setCurrentDraftId(todayDraft.id);
  }, [currentDraftId, drafts, setCurrentDraftId]);

  // Edit mode: select the voucher's location, populate rows once, infer payment type.
  usePosEditVoucherHydration({
    editVoucherId,
    activeCurrency,
    editVoucher,
    editVoucherViewEntries,
    allLocations,
    posAssignedLocations,
    posUser,
    posSelectedLocation,
    setPosSelectedLocation,
    allLedgerAccounts,
    selectedLocation,
    setSelectedLocation,
    setRows,
    setNotes,
    setSaleDate,
    setPaymentAccountType,
    setPaymentAccountId,
    setIsCreditSale,
    setSelectedCustomerId,
  });

  // ── WhatsApp / mutations / autosave ───────────────────────────────────────
  const { handleSendInvoiceWhatsApp, handleSendWhatsAppReport, canSendWhatsApp } = usePosWhatsApp({
    pendingAutoSend,
    setPendingAutoSend,
    pendingStockSend,
    setPendingStockSend,
    activeLocation,
    savedSale,
    setInvoiceWaStatus,
    setStockWaStatus,
    setSendingInvoiceWhatsApp,
    setSendingWhatsApp,
    toast,
  });

  const hasValidItems = useMemo(() => rows.some((row) => row.stockItemId && row.quantity > 0), [rows]);

  const { saveMutation, deleteDraftMutation, saveDraftMutation } = usePosMutations({
    activeLocation,
    posUser,
    editVoucherId,
    editVoucher,
    isSpCompany,
    isGoldenCoastPhase6: goldenCoastPhase6,
    goldenCoastParentCompanyId: goldenCoastReadiness?.parentCompanyId,
    clientSaleIdRef,
    rows,
    isCreditSale,
    paymentAccountType,
    paymentAccountId,
    selectedCustomerId,
    currentDraftId,
    notes,
    writesDisabled: posWritesDisabled,
    lastSavedFingerprintRef,
    setSavedSale,
    setSaleJustCompleted,
    setShowPrintDialog,
    setCurrentDraftId,
    setLastAutosaved,
    setPendingAutoSend,
    setPendingStockSend,
    setStockWaStatus,
    toast,
    refetchDrafts,
  });

  // Keep saveDraftIsPending in sync
  autoSaveStateRef.current.saveDraftIsPending = saveDraftMutation.isPending;

  usePosAutosave({
    autoSaveStateRef,
    autoSaveInProgressRef,
    lastSavedFingerprintRef,
    setCurrentDraftId,
    setLastAutosaved,
    refetchDrafts,
    // An existing receipt must never be silently saved as a new POS draft.
    disabled: posWritesDisabled || !!editVoucherId,
  });

  // ── Handlers ──────────────────────────────────────────────────────────────
  const {
    focusCell,
    handlePrint,
    handleStockPrint,
    handleSaveSale,
    handleNewSale,
    selectItem,
    updateRow,
    ensureItemSellable,
    resolveItemRate,
    handleLoadDraft,
    handleExportInventory,
    handleSummaryExport,
    handleDetailedExport,
    makeHandleKeyDown,
  } = usePOSStatePart2Handlers(args, saveMutation);

  const handleKeyDown = makeHandleKeyDown(searchTerm);
  const matchingItems = useMemo(() => getPosPickerInventory(inventory, searchTerm), [inventory, searchTerm]);
  const matchingItemCount = matchingItems.length;
  const canSellNegativeStock = authUser?.canSellNegativeStock ?? posUser?.canSellNegativeStock ?? false;
  const selectedItemIndex = getPosKeyboardHighlightedIndex(matchingItems, highlightedIndex, canSellNegativeStock);
  const fmtAmount = (v: number) => formatDisplayAmount(activeCurrency, v);
  const goldenCoastPosBlocked = isSpCompany && goldenCoastPhase6 && goldenCoastReadiness?.canPost === false;
  const goldenCoastPosSaveDisabled = isSpCompany && (goldenCoastReadinessLoading || goldenCoastPosBlocked);
  return {
    canSellNegativeStock,
    canSendWhatsApp,
    deleteDraftMutation,
    ensureItemSellable,
    fmtAmount,
    focusCell,
    goldenCoastPosBlocked,
    goldenCoastPosSaveDisabled,
    handleDetailedExport,
    handleExportInventory,
    handleKeyDown,
    handleLoadDraft,
    handleNewSale,
    handlePrint,
    handleSaveSale,
    handleSendInvoiceWhatsApp,
    handleSendWhatsAppReport,
    handleStockPrint,
    handleSummaryExport,
    hasValidItems,
    matchingItemCount,
    resolveItemRate,
    saveDraftMutation,
    saveMutation,
    selectItem,
    selectedItemIndex,
    updateRow,
  };
}
