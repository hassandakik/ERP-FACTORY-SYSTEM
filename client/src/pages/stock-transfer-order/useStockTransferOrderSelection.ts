// Extracted from ./useStockTransferOrderModel.tsx to keep that module under the source-size cap.
import { stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import { useCallback, useEffect } from "react";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import type { OrderItem, StockItemData } from "../stocktransferorder/types";
import { DRAFT_KEY } from "../stocktransferorder/utils";
import type { StockTransferCharge } from "./stockTransferCharges";
import { useMatrixRows, useSelectedLocations } from "./useMatrixDerived";
import { useStockTransferOrderQueries } from "./useStockTransferOrderQueries";
import { useStockTransferOrderDraftEffects } from "./useStockTransferOrderDraftEffects";

export function useStockTransferOrderSelection({
  charges,
  setCharges,
  draftKey,
  hasDraft,
  destinationLocationId,
  editDataLoaded,
  editVoucherId,
  existingTransfer,
  existingVoucher,
  expandedGroups,
  focusedCell,
  isOptional,
  locations,
  matrixRef,
  orderItems,
  prevDialogOpen,
  quantityInputRef,
  quantityPicker,
  selectedLocationIds,
  setAutosaveStatus,
  setDestinationLocationId,
  setEditDataLoaded,
  setExpandedGroups,
  setFocusedCell,
  setHasDraft,
  setHistoryDialogOpen,
  setHistoryItem,
  setHistoryLocation,
  setHistoryPeriod,
  setIsOptional,
  setOrderItems,
  setPickerQuantity,
  setQuantityPicker,
  setSelectedLocationIds,
  setTransferDate,
  stockItems,
  summaryData,
  toast,
  transferDate,
}: Pick<
  Awaited<ReturnType<typeof useStockTransferOrderQueries>>,
  | "charges"
  | "setCharges"
  | "draftKey"
  | "hasDraft"
  | "destinationLocationId"
  | "editDataLoaded"
  | "editVoucherId"
  | "existingTransfer"
  | "existingVoucher"
  | "expandedGroups"
  | "focusedCell"
  | "isOptional"
  | "locations"
  | "matrixRef"
  | "orderItems"
  | "prevDialogOpen"
  | "quantityInputRef"
  | "quantityPicker"
  | "selectedLocationIds"
  | "setAutosaveStatus"
  | "setDestinationLocationId"
  | "setEditDataLoaded"
  | "setExpandedGroups"
  | "setFocusedCell"
  | "setHasDraft"
  | "setHistoryDialogOpen"
  | "setHistoryItem"
  | "setHistoryLocation"
  | "setHistoryPeriod"
  | "setIsOptional"
  | "setOrderItems"
  | "setPickerQuantity"
  | "setQuantityPicker"
  | "setSelectedLocationIds"
  | "setTransferDate"
  | "stockItems"
  | "summaryData"
  | "toast"
  | "transferDate"
>) {
  useStockTransferOrderDraftEffects({
    charges,
    draftKey,
    hasDraft,
    selectedLocationIds,
    destinationLocationId,
    editDataLoaded,
    editVoucherId,
    existingTransfer,
    existingVoucher,
    isOptional,
    locations,
    orderItems,
    setAutosaveStatus,
    setCharges,
    setDestinationLocationId,
    setEditDataLoaded,
    setOrderItems,
    setSelectedLocationIds,
    stockItems,
    transferDate,
  });

  const restoreDraft = async () => {
    try {
      const scoped = draftKey ? localStorage.getItem(draftKey) : null;
      const legacy = !scoped && editVoucherId === null;
      const saved = scoped ?? (legacy ? localStorage.getItem(DRAFT_KEY) : null);
      if (!saved) return;
      const draft = JSON.parse(saved) as {
        destinationLocationId?: number | null;
        orderItems?: OrderItem[];
        charges?: StockTransferCharge[];
        selectedLocationIds?: number[];
        transferDate?: string;
        isOptional?: boolean;
      };
      setDestinationLocationId(draft.destinationLocationId ?? null);
      setCharges(draft.charges ?? []);
      if (draft.selectedLocationIds) setSelectedLocationIds(draft.selectedLocationIds);
      if (draft.orderItems) setOrderItems(draft.orderItems);
      if (draft.transferDate) setTransferDate(new Date(draft.transferDate));
      if (draft.isOptional !== undefined) setIsOptional(draft.isOptional);
      if (legacy && draftKey) {
        localStorage.setItem(draftKey, saved);
        localStorage.removeItem(DRAFT_KEY);
      }
      setHasDraft(false);
      toast({ title: "Draft restored" });
    } catch {
      toast({ title: "Could not restore draft", variant: "destructive" });
    }
  };

  const discardDraft = async () => {
    try {
      if (draftKey) {
        const hadScoped = localStorage.getItem(draftKey) !== null;
        localStorage.removeItem(draftKey);
        if (!hadScoped && editVoucherId === null) localStorage.removeItem(DRAFT_KEY);
      }
      setHasDraft(false);
    } catch {
      toast({ title: stockTransferChargeText("discardFailed"), variant: "destructive" });
    }
  };

  useEffect(() => {
    if (prevDialogOpen.current && !quantityPicker.open) {
      requestAnimationFrame(() => matrixRef.current?.focus({ preventScroll: true }));
    }
    prevDialogOpen.current = quantityPicker.open;
  }, [quantityPicker.open, matrixRef, prevDialogOpen]);

  useEffect(() => {
    if (focusedCell === null) return;
    matrixRef.current?.querySelector('[data-focused="true"]')?.scrollIntoView({
      block: "nearest",
      behavior: "instant",
    });
  }, [focusedCell, matrixRef]);

  const selectedLocations = useSelectedLocations(locations, selectedLocationIds);
  const availableDestinations = locations;

  const toggleGroup = async (groupId: number) => {
    setExpandedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const toggleLocation = async (locationId: number) => {
    setSelectedLocationIds((previous) =>
      previous.includes(locationId) ? previous.filter((id) => id !== locationId) : [...previous, locationId]
    );
  };

  const sortOrderItems = (items: OrderItem[]): OrderItem[] =>
    [...items].sort((left, right) => left.sourceLocationName.localeCompare(right.sourceLocationName));

  const { sortedGroupItems, flatItems, flatRowIndexById } = useMatrixRows(summaryData, expandedGroups);

  const openQuantityPicker = useCallback(
    (item: StockItemData, locationId: number, locationName: string, availableQty: number) => {
      if (availableQty <= 0) {
        toast({
          title: "No Stock",
          description: `${item.name} has no available stock at ${locationName}`,
          variant: "destructive",
        });
        return;
      }

      setQuantityPicker({ open: true, stockItem: item, locationId, locationName, availableQty });
      setPickerQuantity("");
      setTimeout(() => quantityInputRef.current?.focus(), 100);
    },
    [toast, quantityInputRef, setPickerQuantity, setQuantityPicker]
  );

  const handleMatrixKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (quantityPicker.open || flatItems.length === 0 || selectedLocations.length === 0) return;
      const { key } = event;
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Enter"].includes(key)) return;
      event.preventDefault();

      if (key === "Enter" && focusedCell !== null) {
        const item = flatItems[focusedCell.row];
        const location = selectedLocations[focusedCell.col];
        if (item && location) {
          setHistoryItem(item);
          setHistoryLocation(location);
          setHistoryPeriod(getDefaultPeriodValue("this_year"));
          setHistoryDialogOpen(true);
        }
        return;
      }

      setFocusedCell((current) => {
        const maxRow = flatItems.length - 1;
        const maxCol = selectedLocations.length - 1;
        if (current === null) return { row: 0, col: 0 };

        let { row, col } = current;
        switch (key) {
          case "ArrowUp":
            row = Math.max(0, row - 1);
            break;
          case "ArrowDown":
            row = Math.min(maxRow, row + 1);
            break;
          case "ArrowLeft":
            col = Math.max(0, col - 1);
            break;
          case "ArrowRight":
            col = Math.min(maxCol, col + 1);
            break;
          case " ": {
            const item = flatItems[row];
            const location = selectedLocations[col];
            if (item && location) {
              const quantity = item.locationData[location.id]?.quantity || 0;
              if (quantity > 0) openQuantityPicker(item, location.id, location.name, quantity);
            }
            return current;
          }
        }
        return { row, col };
      });
    },
    [
      flatItems,
      selectedLocations,
      quantityPicker.open,
      openQuantityPicker,
      focusedCell,
      setFocusedCell,
      setHistoryDialogOpen,
      setHistoryItem,
      setHistoryLocation,
      setHistoryPeriod,
    ]
  );

  const handleCellClick = async (item: StockItemData, locationId: number, locationName: string, availableQty: number) =>
    openQuantityPicker(item, locationId, locationName, availableQty);
  return {
    availableDestinations,
    discardDraft,
    flatRowIndexById,
    handleCellClick,
    handleMatrixKeyDown,
    restoreDraft,
    selectedLocations,
    sortOrderItems,
    sortedGroupItems,
    toggleGroup,
    toggleLocation,
  };
}
