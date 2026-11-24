// Extracted from ./useStockTransferOrderModelPart2.ts
import { useEffect } from "react";
import type { OrderItem } from "../stocktransferorder/types";
import { DRAFT_KEY } from "../stocktransferorder/utils";
import type { useStockTransferOrderModelPart1 } from "./useStockTransferOrderModelPart1";

export function useStockTransferOrderModelPart2DraftEffects({
  autosaveTimer,
  destinationLocationId,
  editDataLoaded,
  editVoucherId,
  existingTransfer,
  existingVoucher,
  isOptional,
  locations,
  orderItems,
  setAutosaveStatus,
  setDestinationLocationId,
  setEditDataLoaded,
  setHasDraft,
  setOrderItems,
  setSelectedLocationIds,
  stockItems,
  transferDate,
}: Pick<
  Awaited<ReturnType<typeof useStockTransferOrderModelPart1>>,
  | "autosaveTimer"
  | "destinationLocationId"
  | "editDataLoaded"
  | "editVoucherId"
  | "existingTransfer"
  | "existingVoucher"
  | "isOptional"
  | "locations"
  | "orderItems"
  | "setAutosaveStatus"
  | "setDestinationLocationId"
  | "setEditDataLoaded"
  | "setHasDraft"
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

    setEditDataLoaded(true);
  }, [
    editVoucherId,
    existingTransfer,
    existingVoucher,
    locations,
    stockItems,
    editDataLoaded,
    setDestinationLocationId,
    setEditDataLoaded,
    setOrderItems,
    setSelectedLocationIds,
  ]);

  useEffect(() => {
    if (editVoucherId !== null) return;
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (!saved) return;
      const draft = JSON.parse(saved) as {
        orderItems?: OrderItem[];
        destinationLocationId?: number | null;
      };
      if (draft.orderItems?.length || draft.destinationLocationId) setHasDraft(true);
    } catch {
      // Draft restoration is best effort only.
    }
  }, [editVoucherId, setHasDraft]);

  useEffect(() => {
    if (editVoucherId !== null) return;
    if (!destinationLocationId && orderItems.length === 0) return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);

    autosaveTimer.current = setTimeout(() => {
      setAutosaveStatus("saving");
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({
            destinationLocationId,
            orderItems,
            transferDate: transferDate.toISOString(),
            isOptional,
            savedAt: new Date().toISOString(),
          })
        );
        setAutosaveStatus("saved");
      } catch {
        setAutosaveStatus("failed");
      }
    }, 800);

    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [destinationLocationId, orderItems, transferDate, isOptional, editVoucherId, autosaveTimer, setAutosaveStatus]);
}
