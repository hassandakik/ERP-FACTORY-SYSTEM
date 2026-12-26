// Extracted from ./useStockTransferOrderSelection.ts
import { matchesSavedCharges } from "./stockTransferChargeGuards";
import { orderShape } from "./stockTransferChargeActions";
import { toIsoLocalDate } from "@/lib/format/dates";
import { rememberHydratedVoucherVersion } from "@/lib/voucherEditVersion";
import { useEffect } from "react";
import type { ExistingStockTransfer, ExistingStockTransferItem, OrderItem } from "../stocktransferorder/types";
import type { StockTransferCharge } from "./stockTransferCharges";
import type { useStockTransferOrderQueries } from "./useStockTransferOrderQueries";

type DraftEffectsInput = Pick<
  Awaited<ReturnType<typeof useStockTransferOrderQueries>>,
  | "charges"
  | "draftKey"
  | "hasDraft"
  | "setHasDraft"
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
>;

/** Saved charges in editor form, with stable row ids for the transfer being edited. */
export function savedChargesForEditing(transfer: ExistingStockTransfer): StockTransferCharge[] {
  return (transfer.charges ?? []).map((charge, index) => ({
    ...charge,
    id: `saved-${transfer.id}-${index}`,
    debitAccountId: String(charge.debitAccountId),
    creditAccountId: String(charge.creditAccountId),
  }));
}

function toOrderItem(
  item: ExistingStockTransferItem,
  locations: DraftEffectsInput["locations"],
  stockItems: DraftEffectsInput["stockItems"]
): OrderItem {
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
}

/** Load the transfer being edited into the form once its locations and items are known. */
function useEditTransferPreload({
  editDataLoaded,
  editVoucherId,
  existingTransfer,
  existingVoucher,
  locations,
  setCharges,
  setDestinationLocationId,
  setEditDataLoaded,
  setOrderItems,
  setSelectedLocationIds,
  stockItems,
}: DraftEffectsInput) {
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

      setOrderItems(existingTransfer.items.map((item) => toOrderItem(item, locations, stockItems)));
    }

    if (existingTransfer.charges) setCharges(savedChargesForEditing(existingTransfer));
    // The date and state follow the voucher as it is refetched; the lines stay as loaded here.
    rememberHydratedVoucherVersion({ id: editVoucherId, editVersion: existingTransfer.editVersion });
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
}

type DraftContent = Pick<
  DraftEffectsInput,
  "charges" | "destinationLocationId" | "isOptional" | "orderItems" | "selectedLocationIds" | "transferDate"
>;

/** The form still shows the transfer exactly as it was saved. */
function matchesSavedTransfer(
  content: DraftContent,
  { existingTransfer, existingVoucher }: Pick<DraftEffectsInput, "existingTransfer" | "existingVoucher">
): boolean {
  if (!existingTransfer) return false;
  return (
    matchesSavedCharges(existingTransfer, content.charges) &&
    orderShape(content.orderItems) === orderShape(existingTransfer.items ?? []) &&
    content.destinationLocationId === existingTransfer.destinationLocationId &&
    content.isOptional === existingVoucher?.optional &&
    toIsoLocalDate(content.transferDate) === existingVoucher?.voucherDate?.slice(0, 10)
  );
}

/** The draft kept on this device holds the same content as the form. */
function matchesCachedDraft(draftKey: string, content: DraftContent): boolean {
  const cached = JSON.parse(localStorage.getItem(draftKey) ?? "null");
  return (
    Boolean(cached) &&
    cached.destinationLocationId === content.destinationLocationId &&
    cached.isOptional === content.isOptional &&
    cached.transferDate === content.transferDate.toISOString() &&
    JSON.stringify(cached.orderItems) === JSON.stringify(content.orderItems) &&
    JSON.stringify(cached.selectedLocationIds) === JSON.stringify(content.selectedLocationIds) &&
    JSON.stringify(cached.charges) === JSON.stringify(content.charges)
  );
}

/** Keep this company's draft in local storage; an edit keeps one only while it has charges. */
function useStockTransferDraftAutosave({
  existingTransfer,
  existingVoucher,
  charges,
  draftKey,
  hasDraft,
  setHasDraft,
  selectedLocationIds,
  destinationLocationId,
  editDataLoaded,
  editVoucherId,
  isOptional,
  orderItems,
  setAutosaveStatus,
  transferDate,
}: DraftEffectsInput) {
  useEffect(() => {
    if (!draftKey || (editVoucherId !== null && !editDataLoaded)) return;
    try {
      const content = {
        charges,
        destinationLocationId,
        isOptional,
        orderItems,
        selectedLocationIds,
        transferDate,
      };
      const unchanged = matchesSavedTransfer(content, { existingTransfer, existingVoucher });
      if (hasDraft) {
        // Older clients cached even untouched posted orders. Keep any differing local data.
        if (!unchanged || existingTransfer?.chargeLifecycleStatus !== "posted") return;
        if (!matchesCachedDraft(draftKey, content)) return;
        setHasDraft(false);
      }
      if (unchanged || (charges.length === 0 && (editVoucherId !== null || orderItems.length === 0))) {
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
    existingTransfer,
    existingVoucher,
    draftKey,
    hasDraft,
    setHasDraft,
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

export function useStockTransferOrderDraftEffects(input: DraftEffectsInput) {
  useEditTransferPreload(input);
  useStockTransferDraftAutosave(input);
}
