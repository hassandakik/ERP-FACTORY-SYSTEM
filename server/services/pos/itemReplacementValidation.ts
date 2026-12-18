/** Validation of POS item replacement requests before the sales are rebuilt. */
import type { salesItems } from "@shared/schema";
import { toInventoryDecimal } from "../../lib/inventoryMath";
import type { PosItemReplacementInput } from "./itemReplacementPlan";
import { defined } from "@shared/defined";

export class PosReplacementAbort extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>
  ) {
    super(String(body.message || "POS item replacement failed"));
  }
}

type ReplacementSourceRow = { saleItem: Pick<typeof salesItems.$inferSelect, "stockItemId" | "quantity"> };

/** Validates each replacement, groups them by sale item and checks no sale item is over-replaced. */
export function groupValidatedReplacements(
  replacements: PosItemReplacementInput[],
  saleRowById: ReadonlyMap<number, ReplacementSourceRow>
): Map<number, PosItemReplacementInput[]> {
  const replacementsBySaleItem = new Map<number, PosItemReplacementInput[]>();
  for (const replacement of replacements) {
    if (!Number.isFinite(replacement.quantity) || replacement.quantity <= 0) {
      throw new PosReplacementAbort(400, { message: "Replacement quantity must be greater than zero" });
    }
    const sourceRow = defined(saleRowById.get(replacement.saleItemId), `sale item ${replacement.saleItemId}`);
    if (sourceRow.saleItem.stockItemId === replacement.replacementStockItemId) {
      throw new PosReplacementAbort(400, { message: "Replacement item must be different from the original item" });
    }
    const rows = replacementsBySaleItem.get(replacement.saleItemId) || [];
    rows.push(replacement);
    replacementsBySaleItem.set(replacement.saleItemId, rows);
  }

  for (const [saleItemId, rows] of replacementsBySaleItem) {
    const originalQty = toInventoryDecimal(
      defined(saleRowById.get(saleItemId), `sale item ${saleItemId}`).saleItem.quantity
    );
    const totalReplaceQty = rows.reduce(
      (sum, row) => sum.plus(toInventoryDecimal(row.quantity)),
      toInventoryDecimal(0)
    );
    if (totalReplaceQty.greaterThan(originalQty)) {
      throw new PosReplacementAbort(400, {
        message: `Replacement quantity for sale item ${saleItemId} exceeds the sold quantity ${originalQty.toString()}`,
      });
    }
  }
  return replacementsBySaleItem;
}
