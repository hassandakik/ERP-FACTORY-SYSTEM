// Extracted from ./useStockTransferOrderQueries.ts
import { useEditSourceQuery } from "@/hooks/use-edit-source-query";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useToast } from "@/hooks/use-toast";
import type { ExistingStockTransfer, Location, OrderItem, QuantityPickerState } from "../stocktransferorder/types";
import { SESSION_STATE_KEY, STORAGE_KEY } from "../stocktransferorder/utils";
import { useStockMovementDialogs } from "./useStockMovementDialogs";
import { useStockTransferDraftState } from "./useStockTransferDraftState";
import { API } from "@/lib/api/endpoints";
import { stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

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
  if (!response.ok) throw new Error(stockTransferOrderText("stock-transfer-order.failedToFetchTransfer"));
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

  const draft = useStockTransferDraftState(selectedCompany?.id, editVoucherId);
  const [revisionsExpanded, setRevisionsExpanded] = useState(false);

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileSearchTerm, setMobileSearchTerm] = useState("");
  const [mobileSourceLocationId, setMobileSourceLocationId] = useState<number | null>(null);
  const [mobileQty, setMobileQty] = useState("");
  const [mobileSelectedItemId, setMobileSelectedItemId] = useState<number | null>(null);

  const stockMovement = useStockMovementDialogs(selectedCompany);

  const { data: locations = [] } = useQuery<Location[]>({ queryKey: [API.locations.list.path] });

  const { data: existingTransfer } = useEditSourceQuery<ExistingStockTransfer | undefined>({
    queryKey: [API.stockTransfers.root.path, editVoucherId, "chargeDetails", selectedCompany?.id],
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
    draft,
    ...draft,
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
    locations,
    stockMovement,
    existingTransfer,
  };
}
