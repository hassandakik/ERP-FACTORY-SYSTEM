// Extracted from ./useCombinedInventoryData.ts
import type { CombinedRow, ContainerDetailPayload, InventoryRow } from "./CombinedInventoryTypes";

export const idKey = (id: number | null | undefined) => (id != null && id !== 0 ? `id:${id}` : null);
export const nameKey = (name: string) => `name:${(name || "").toLowerCase().trim()}`;

/** Add one OTW container's PO lines to the combined rows, keyed by stock item id, or by name for legacy rows. */
export function addContainerItems(map: Map<string, CombinedRow>, containerData: ContainerDetailPayload | undefined) {
  containerData?.pos?.forEach((po) => {
    po.items?.forEach((item) => {
      const qty = parseFloat(item.quantity || "0");
      const rate = parseFloat(item.rate || "0");
      const itemName = item.stockItemName || item.itemName || "";
      const key = idKey(item.stockItemId) ?? nameKey(itemName);

      const existing = map.get(key);
      if (existing) {
        existing.otwQty += qty;
        existing.totalQty += qty;
        existing.otwWeightedCostSum += qty * rate;
      } else {
        map.set(key, {
          stockItemId: item.stockItemId ?? null,
          stockItemName: itemName,
          stockGroupId: item.stockGroupId ?? null,
          stockGroupName: item.stockGroupName || "",
          otwQty: qty,
          inHandQty: 0,
          totalQty: qty,
          inHandValue: 0,
          otwWeightedCostSum: qty * rate,
          avgRate: 0,
          combinedValue: 0,
        });
      }
    });
  });
}

/** A container's detail query has settled on a fresh answer whose POs all carry item lists. */
export function isContainerDetailComplete(q: {
  data: unknown;
  isSuccess: boolean;
  isError: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
}) {
  const details = q.data as ContainerDetailPayload | undefined;
  if (!q.isSuccess || q.isError || q.isFetching || q.isPlaceholderData) return false;
  return Array.isArray(details?.pos) && details.pos.every((po) => Array.isArray(po.items));
}

/** Add an in-hand inventory row to the combined row that already holds its OTW stock. */
export function addInHandToRow(existing: CombinedRow, inv: InventoryRow, qty: number, value: number) {
  existing.inHandQty += qty;
  existing.totalQty += qty;
  existing.inHandValue += value;
  // Backfill group info if the OTW entry lacked it
  if (!existing.stockGroupId && inv.stockGroupId) {
    existing.stockGroupId = inv.stockGroupId;
    existing.stockGroupName = inv.stockGroupName;
  }
  // Prefer the canonical name from inventory (from stockItems.name join)
  if (!existing.stockItemName && inv.stockItemName) {
    existing.stockItemName = inv.stockItemName;
  }
}
