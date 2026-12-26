// Extracted from ./useFactoryPosProductEntry.ts
import type { CartRow, InventoryItem } from "./types";
import { factorySalesText } from "@/i18n/catalog/factory-sales";

export function buildAddOrIncrementProduct(
  setRows: React.Dispatch<React.SetStateAction<CartRow[]>>,
  toast: ReturnType<typeof import("@/hooks/use-toast").useToast>["toast"]
) {
  return (item: InventoryItem) => {
    setRows((prev) => {
      const existingIdx = prev.findIndex((r) => !r.refSacReference && r.productId === item.productId);
      if (existingIdx !== -1) {
        const existing = prev[existingIdx];
        if (existing.quantity >= item.quantity) {
          toast({
            title: factorySalesText("factory-sales.notEnoughStock"),
            description: factorySalesText("factory-sales.onlyAvailable", { quantity: String(item.quantity) }),
            variant: "destructive",
          });
          return prev;
        }
        return prev.map((r, i) => (i === existingIdx ? { ...r, quantity: r.quantity + 1 } : r));
      }
      // Add new row before trailing empty row if one exists
      const newRow: CartRow = buildNewRow(item);
      const lastRow = prev[prev.length - 1];
      if (lastRow && !lastRow.productId) {
        return [...prev.slice(0, -1), newRow, lastRow];
      }
      return [...prev, newRow];
    });
  };
}

function buildNewRow(item: InventoryItem): CartRow {
  return {
    id: String(Date.now()),
    productId: item.productId,
    productName: item.productName,
    articleCode: item.articleCode,
    availableQty: item.quantity,
    quantity: 1,
    unitPrice: parseFloat(item.sellingPrice || "0"),
    weightPerBale: item.quantity > 0 ? (item.totalWeight || 0) / item.quantity : 0,
  };
}
