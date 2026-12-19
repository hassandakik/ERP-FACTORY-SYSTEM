// Extracted from ./useStockTransferOrderModel.tsx to keep that module under the source-size cap.
import { defined } from "@shared/defined";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  ExistingVoucherHeader,
  LocationSummaryResponse,
  StockItemOption,
  StockTransferRevision,
} from "../stocktransferorder/types";
import { STORAGE_KEY } from "../stocktransferorder/utils";
import { useStockTransferOrderFormState } from "./useStockTransferOrderFormState";
import { API } from "@/lib/api/endpoints";

export function isGloballyHandledError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "_handledGlobally" in error &&
    (error as { _handledGlobally?: boolean })._handledGlobally === true
  );
}

async function fetchVoucherHeader(editVoucherId: number | null) {
  const response = await fetch(`/api/vouchers/${editVoucherId}`, { credentials: "include" });
  if (!response.ok) throw new Error("Failed to fetch voucher");
  return (await response.json()) as ExistingVoucherHeader;
}

async function fetchRevisions(transferId: number) {
  const response = await fetch(`/api/stock-transfers/${transferId}/revisions`, {
    credentials: "include",
  });
  if (!response.ok) throw new Error("Failed to fetch revisions");
  return (await response.json()) as StockTransferRevision[];
}

async function fetchLocationSummary(selectedLocationIds: number[]): Promise<LocationSummaryResponse> {
  const params = new URLSearchParams();
  if (selectedLocationIds.length > 0) {
    params.append("locationIds", selectedLocationIds.join(","));
  }
  const response = await fetch(`/api/location-summary?${params.toString()}`, {
    credentials: "include",
  });
  if (!response.ok) throw new Error("Failed to fetch location summary");
  return response.json();
}

export function useStockTransferOrderQueries() {
  const formState = useStockTransferOrderFormState();
  const {
    navigate,
    toast,
    selectedCompany,
    formatAmount,
    editVoucherId,
    selectedLocationIds,
    setSelectedLocationIds,
    expandedGroups,
    setExpandedGroups,
    locationDialogOpen,
    setLocationDialogOpen,
    destinationLocationId,
    setDestinationLocationId,
    orderItems,
    setOrderItems,
    quantityPicker,
    setQuantityPicker,
    pickerQuantity,
    setPickerQuantity,
    validationErrors,
    setValidationErrors,
    isProcessing,
    setIsProcessing,
    transferDate,
    setTransferDate,
    isOptional,
    setIsOptional,
    editDataLoaded,
    setEditDataLoaded,
    quantityInputRef,
    matrixRef,
    focusedCell,
    setFocusedCell,
    prevDialogOpen,
    charges,
    setCharges,
    draftKey,
    autosaveStatus,
    setAutosaveStatus,
    hasDraft,
    setHasDraft,
    revisionsExpanded,
    setRevisionsExpanded,
    mobileSheetOpen,
    setMobileSheetOpen,
    mobileSearchTerm,
    setMobileSearchTerm,
    mobileSourceLocationId,
    setMobileSourceLocationId,
    mobileQty,
    setMobileQty,
    mobileSelectedItemId,
    setMobileSelectedItemId,
    historyDialogOpen,
    setHistoryDialogOpen,
    historyItem,
    setHistoryItem,
    historyLocation,
    setHistoryLocation,
    historyPeriod,
    setHistoryPeriod,
    detailOpen,
    setDetailOpen,
    detailYear,
    setDetailYear,
    detailMonth,
    setDetailMonth,
    detailMonthName,
    setDetailMonthName,
    detailDirection,
    setDetailDirection,
    locations,
    historyData,
    historyLoading,
    detailData,
    detailLoading,
    existingTransfer,
  } = formState;

  const { data: existingVoucher } = useQuery<ExistingVoucherHeader | undefined>({
    queryKey: [API.vouchers.root.path, editVoucherId],
    queryFn: () => fetchVoucherHeader(editVoucherId),
    enabled: !!editVoucherId,
  });

  const { data: stockItems = [] } = useQuery<StockItemOption[]>({
    queryKey: [API.stockItems.light.path, selectedCompany?.id],
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });

  const { data: revisions = [] } = useQuery<StockTransferRevision[]>({
    queryKey: [
      API.stockTransfers.root.path,
      existingTransfer?.id,
      "revisions",
      selectedCompany?.id,
      selectedCompany?.role,
    ],
    queryFn: () => fetchRevisions(defined(existingTransfer, "existing transfer").id),
    enabled: !!existingTransfer?.id,
  });

  const { data: summaryData, isLoading } = useQuery<LocationSummaryResponse>({
    queryKey: ["/api/location-summary", { locationIds: selectedLocationIds.join(",") }],
    queryFn: () => fetchLocationSummary(selectedLocationIds),
    enabled: selectedLocationIds.length > 0,
  });

  useEffect(() => {
    if (!editVoucherId) localStorage.setItem(STORAGE_KEY, JSON.stringify(selectedLocationIds));
  }, [selectedLocationIds, editVoucherId]);

  useEffect(() => {
    if (!editVoucherId || !existingVoucher) return;
    if (existingVoucher.voucherDate) {
      const parts = existingVoucher.voucherDate.split("-");
      if (parts.length === 3) {
        setTransferDate(new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2])));
      } else {
        setTransferDate(new Date(existingVoucher.voucherDate));
      }
    }
    setIsOptional(existingVoucher.optional === true);
  }, [editVoucherId, existingVoucher, setTransferDate, setIsOptional]);
  return {
    charges,
    setCharges,
    draftKey,
    autosaveStatus,
    destinationLocationId,
    detailData,
    detailDirection,
    detailLoading,
    detailMonth,
    detailMonthName,
    detailOpen,
    detailYear,
    editDataLoaded,
    editVoucherId,
    existingTransfer,
    existingVoucher,
    expandedGroups,
    focusedCell,
    formatAmount,
    hasDraft,
    historyData,
    historyDialogOpen,
    historyItem,
    historyLoading,
    historyLocation,
    historyPeriod,
    isLoading,
    isOptional,
    isProcessing,
    locationDialogOpen,
    locations,
    matrixRef,
    mobileQty,
    mobileSearchTerm,
    mobileSelectedItemId,
    mobileSheetOpen,
    mobileSourceLocationId,
    navigate,
    orderItems,
    pickerQuantity,
    prevDialogOpen,
    quantityInputRef,
    quantityPicker,
    revisions,
    revisionsExpanded,
    selectedCompany,
    selectedLocationIds,
    setAutosaveStatus,
    setDestinationLocationId,
    setDetailDirection,
    setDetailMonth,
    setDetailMonthName,
    setDetailOpen,
    setDetailYear,
    setEditDataLoaded,
    setExpandedGroups,
    setFocusedCell,
    setHasDraft,
    setHistoryDialogOpen,
    setHistoryItem,
    setHistoryLocation,
    setHistoryPeriod,
    setIsOptional,
    setIsProcessing,
    setLocationDialogOpen,
    setMobileQty,
    setMobileSearchTerm,
    setMobileSelectedItemId,
    setMobileSheetOpen,
    setMobileSourceLocationId,
    setOrderItems,
    setPickerQuantity,
    setQuantityPicker,
    setRevisionsExpanded,
    setSelectedLocationIds,
    setTransferDate,
    setValidationErrors,
    stockItems,
    summaryData,
    toast,
    transferDate,
    validationErrors,
  };
}
