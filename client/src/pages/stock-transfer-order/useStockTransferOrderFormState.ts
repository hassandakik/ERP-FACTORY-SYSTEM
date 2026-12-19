// Extracted from ./useStockTransferOrderQueries.ts
import { defined } from "@shared/defined";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import { useToast } from "@/hooks/use-toast";
import type {
  ExistingStockTransfer,
  Location,
  OrderItem,
  QuantityPickerState,
  StockItemData,
} from "../stocktransferorder/types";
import type { StockTransferCharge } from "./stockTransferCharges";
import {
  DRAFT_KEY,
  hasRestorableStockTransferDraft,
  SESSION_STATE_KEY,
  stockTransferDraftKey,
  STORAGE_KEY,
} from "../stocktransferorder/utils";
import { API } from "@/lib/api/endpoints";

function readEditVoucherId(): number | null {
  const params = new URLSearchParams(window.location.search);
  const value = params.get("edit");
  return value ? parseInt(value) : null;
}

function readSavedSourceLocationIds(): number[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

/** The new-order screen state saved for this tab, consumed once; editing never restores it. */
function takeSessionSnapshot(editVoucherId: number | null) {
  if (editVoucherId !== null) return null;
  try {
    const saved = sessionStorage.getItem(SESSION_STATE_KEY);
    if (saved) {
      sessionStorage.removeItem(SESSION_STATE_KEY);
      return JSON.parse(saved) as {
        expandedGroups?: number[];
        destinationLocationId?: number | null;
        orderItems?: OrderItem[];
      };
    }
  } catch {
    // Session restoration is a convenience only.
  }
  return null;
}

async function fetchExistingTransfer(editVoucherId: number | null) {
  const response = await fetch(`/api/stock-transfers?voucherId=${editVoucherId}&chargeDetails=1`, {
    credentials: "include",
  });
  if (!response.ok) throw new Error("Failed to fetch transfer");
  const data = (await response.json()) as ExistingStockTransfer | ExistingStockTransfer[];
  return Array.isArray(data) ? data[0] : data;
}

export function useStockTransferOrderFormState() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();

  const editVoucherId = readEditVoucherId();

  const [selectedLocationIds, setSelectedLocationIds] = useState<number[]>(readSavedSourceLocationIds);

  const sessionSnapshot = takeSessionSnapshot(editVoucherId);

  const [expandedGroups, setExpandedGroups] = useState<Set<number>>(
    () => new Set<number>(sessionSnapshot?.expandedGroups || [])
  );
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [destinationLocationId, setDestinationLocationId] = useState<number | null>(
    () => sessionSnapshot?.destinationLocationId ?? null
  );
  const [orderItems, setOrderItems] = useState<OrderItem[]>(() => sessionSnapshot?.orderItems || []);
  const [quantityPicker, setQuantityPicker] = useState<QuantityPickerState>({
    open: false,
    stockItem: null,
    locationId: 0,
    locationName: "",
    availableQty: 0,
  });
  const [pickerQuantity, setPickerQuantity] = useState("");
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transferDate, setTransferDate] = useState<Date>(new Date());
  const [isOptional, setIsOptional] = useState(false);
  const [editDataLoaded, setEditDataLoaded] = useState(false);

  const quantityInputRef = useRef<HTMLInputElement>(null);
  const matrixRef = useRef<HTMLDivElement>(null);
  const [focusedCell, setFocusedCell] = useState<{ row: number; col: number } | null>(null);
  const prevDialogOpen = useRef(false);

  const [autosaveStatus, setAutosaveStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const draftKey = stockTransferDraftKey(selectedCompany?.id, editVoucherId);
  const [charges, setCharges] = useState<StockTransferCharge[]>([]);
  const [hasDraft, setHasDraft] = useState(() => {
    try {
      if (!draftKey) return false;
      const legacy = editVoucherId === null ? localStorage.getItem(DRAFT_KEY) : null;
      return hasRestorableStockTransferDraft(localStorage.getItem(draftKey) ?? legacy);
    } catch {
      return false;
    }
  });

  const [revisionsExpanded, setRevisionsExpanded] = useState(false);

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileSearchTerm, setMobileSearchTerm] = useState("");
  const [mobileSourceLocationId, setMobileSourceLocationId] = useState<number | null>(null);
  const [mobileQty, setMobileQty] = useState("");
  const [mobileSelectedItemId, setMobileSelectedItemId] = useState<number | null>(null);

  const [historyDialogOpen, setHistoryDialogOpen] = useState(false);
  const [historyItem, setHistoryItem] = useState<StockItemData | null>(null);
  const [historyLocation, setHistoryLocation] = useState<Location | null>(null);
  const [historyPeriod, setHistoryPeriod] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("this_year"));

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailYear, setDetailYear] = useState(new Date().getFullYear());
  const [detailMonth, setDetailMonth] = useState(0);
  const [detailMonthName, setDetailMonthName] = useState("");
  const [detailDirection, setDetailDirection] = useState<"in" | "out">("out");

  const { data: locations = [] } = useQuery<Location[]>({ queryKey: [API.locations.list.path] });

  const {
    data: loadedHistoryData,
    isLoading: historyPending,
    isFetching: historyFetching,
    isError: historyError,
  } = useQuery<unknown>({
    queryKey: [
      API.locations.list.path,
      historyLocation?.id,
      "stock-items",
      historyItem?.id,
      "monthly-summary",
      {
        companyId: selectedCompany?.id,
        role: selectedCompany?.role,
        startDate: historyPeriod.fromDate,
        endDate: historyPeriod.toDate,
      },
    ],
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `/api/locations/${defined(historyLocation, "history location").id}/stock-items/${defined(historyItem, "history item").id}/monthly-summary?startDate=${historyPeriod.fromDate}&endDate=${historyPeriod.toDate}`,
        { credentials: "include", signal }
      );
      if (!response.ok) throw new Error("Failed to fetch history");
      return response.json();
    },
    enabled: !!selectedCompany?.id && historyDialogOpen && !!historyItem && !!historyLocation,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const {
    data: loadedDetailData,
    isLoading: detailPending,
    isFetching: detailFetching,
    isError: detailError,
  } = useQuery<unknown>({
    queryKey: [
      API.locations.list.path,
      historyLocation?.id,
      "stock-items",
      historyItem?.id,
      "monthly-detail",
      { companyId: selectedCompany?.id, role: selectedCompany?.role, year: detailYear, month: detailMonth },
    ],
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `/api/locations/${defined(historyLocation, "history location").id}/stock-items/${defined(historyItem, "history item").id}/monthly-detail?year=${detailYear}&month=${detailMonth}`,
        { credentials: "include", signal }
      );
      if (!response.ok) throw new Error("Failed to fetch detail");
      return response.json();
    },
    enabled: !!selectedCompany?.id && detailOpen && !!historyItem && !!historyLocation && detailMonth > 0,
    staleTime: 0,
    refetchOnMount: "always",
  });

  // Do not offer facets over stale sensitive history while reauthorizing or after a failed read.
  const historyData = selectedCompany?.id && !historyError && !historyFetching ? loadedHistoryData : undefined;
  const detailData = selectedCompany?.id && !detailError && !detailFetching ? loadedDetailData : undefined;
  const historyLoading = historyPending || historyFetching;
  const detailLoading = detailPending || detailFetching;

  const { data: existingTransfer } = useQuery<ExistingStockTransfer | undefined>({
    queryKey: [API.stockTransfers.root.path, editVoucherId],
    queryFn: () => fetchExistingTransfer(editVoucherId),
    enabled: !!editVoucherId,
  });
  return {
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
  };
}
