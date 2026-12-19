// Extracted from ./useStockTransferOrderSelection.ts
import { useEffect } from "react";
import type { OrderItem } from "../stocktransferorder/types";
import type { useStockTransferOrderQueries } from "./useStockTransferOrderQueries";

export function useStockTransferOrderDraftEffects({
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
}: Pick<
  Awaited<ReturnType<typeof useStockTransferOrderQueries>>,
  | "charges"
  | "draftKey"
  | "hasDraft"
  | "selectedLocationIds"
  | "destinationLocationId"
  | "editDataLoaded"
  | "editVoucherId"
  | "existingTransfer"
  | "existingVoucher"
  | "isOptional"
  | "locations"
  | "orderItems"
  | "setAutosaveStatus"
  | "setCharges"
  | "setDestinationLocationId"
  | "setEditDataLoaded"
  | "setOrderItems"
  | "setSelectedLocationIds"
  | "stockItems"
  | "transferDate"
>) {
  useEffect(() => {
    if (
      !editVoucherId ||
      !existingTransfer ||
      !existingVoucher ||
      locations.length === 0 ||
      stockItems.length === 0 ||
      editDataLoaded
    ) {
      return;
    }

    const destinationId = existingTransfer.destinationLocationId;
    if (destinationId) setDestinationLocationId(destinationId);

    if (existingTransfer.items?.length) {
      // Editing a transfer only needs the source locations that are actually
      // referenced by its items. Selecting every company location can turn the
      // inventory matrix into a very large grid and cause severe layout churn
      // and browser freezes while the edit form hydrates.
      const sourceLocationIds = Array.from(
        new Set(
          existingTransfer.items
            .map((item) => item.sourceLocationId)
            .filter((id): id is number => typeof id === "number" && id > 0)
        )
      );
      setSelectedLocationIds(sourceLocationIds);

      const preloaded: OrderItem[] = existingTransfer.items.map((item) => {
        const sourceLocation = locations.find((location) => location.id === item.sourceLocationId);
        const stockItem = stockItems.find((candidate) => candidate.id === item.stockItemId);
        return {
          stockItemId: item.stockItemId,
          stockItemName: stockItem?.name || "",
          stockItemCode: stockItem?.code || "",
          uom: stockItem?.uom || "",
          sourceLocationId: item.sourceLocationId ?? 0,
          sourceLocationName: sourceLocation?.name || "",
          quantity: parseFloat(String(item.quantity)) || 0,
          availableQty: parseFloat(String(item.quantity)) || 0,
          rate: parseFloat(String(item.rate ?? 0)) || 0,
        };
      });
      setOrderItems(preloaded);
    }

    if (existingTransfer.charges)
      setCharges(
        existingTransfer.charges.map((charge, index) => ({
          ...charge,
          id: `saved-${existingTransfer.id}-${index}`,
          debitAccountId: String(charge.debitAccountId),
          creditAccountId: String(charge.creditAccountId),
        }))
      );
    setEditDataLoaded(true);
  }, [
    editVoucherId,
    existingTransfer,
    existingVoucher,
    locations,
    stockItems,
    editDataLoaded,
    setDestinationLocationId,
    setCharges,
    setEditDataLoaded,
    setOrderItems,
    setSelectedLocationIds,
  ]);

  useEffect(() => {
    if (!draftKey || hasDraft || (editVoucherId !== null && !editDataLoaded)) return;
    try {
      if ((editVoucherId !== null && charges.length === 0) || (orderItems.length === 0 && charges.length === 0)) {
        localStorage.removeItem(draftKey);
        setAutosaveStatus("idle");
        return;
      }
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          destinationLocationId,
          orderItems,
          charges,
          selectedLocationIds,
          transferDate: transferDate.toISOString(),
          isOptional,
          savedAt: new Date().toISOString(),
        })
      );
      setAutosaveStatus("saved");
    } catch {
      setAutosaveStatus("failed");
    }
  }, [
    draftKey,
    hasDraft,
    editVoucherId,
    editDataLoaded,
    destinationLocationId,
    orderItems,
    charges,
    selectedLocationIds,
    transferDate,
    isOptional,
    setAutosaveStatus,
  ]);
}
