/**
 * Standalone browser offline mode (Phase 13–15): the business operations a
 * laptop's browser may record while it has no internet and later deliver
 * straight to the cloud. No factory LAN server is involved.
 *
 * A browser sends only what the person entered (the same body the live route
 * takes). The cloud adds the signed-in user and company itself and builds the
 * same evidence envelope the Phase 9 replay handlers already apply exactly
 * once, so a browser can never assert another user, company or a computed
 * figure (prices, costs, balances).
 */
import { businessDayOf } from "../../lib/dateUtils";
import { inventoryQuantity } from "../../lib/inventoryMath";
import { toMoney } from "../../lib/money";
import {
  PHASE9_STOCK_ADJUST_KIND,
  PHASE9_STOCK_TRANSFER_KIND,
  phase9StockAdjustEnvelope,
  phase9StockTransferEnvelope,
} from "../../edge/stockEnvelope.mjs";
import {
  PHASE9_STOCK_ITEM_CREATE_KIND,
  phase9StockItemCreateEnvelope,
} from "../../edge/stockItemLifecycleEnvelope.mjs";
import { stockTransferEvidence } from "../../routes/fiscal-transfers/stockTransferOfflineEvidence";
import { BrowserOperationRefusal, body, day, type BrowserOperationKind } from "./browserOperationKindsHelpers.ts";
export function positiveId(value: unknown, code: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new BrowserOperationRefusal(code);
  return id;
}

export function decimalOrNull(value: unknown): string | null {
  if (value == null || value === "") return null;
  return toMoney(String(value)).toFixed();
}

export const browserStockOperations: Readonly<Record<string, BrowserOperationKind>> = {
  // POST /api/inventory/quick-adjust
  [PHASE9_STOCK_ADJUST_KIND]: {
    stream: "stock",
    route: { method: "POST", path: "/api/inventory/quick-adjust" },
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      if (input.type !== "add" && input.type !== "subtract") {
        throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
      }
      return phase9StockAdjustEnvelope({
        companyId: actor.companyId,
        localMovementId: localRef,
        stockItemId: positiveId(input.stockItemId, "OFFLINE_BROWSER_ITEM_INVALID"),
        locationId: positiveId(input.locationId, "OFFLINE_BROWSER_LOCATION_INVALID"),
        actorUserId: actor.userId,
        actorUsername: actor.username,
        requestId: operationId,
        direction: input.type,
        quantity: inventoryQuantity(String(input.quantity ?? "")),
        occurredAt: capturedAt,
        businessDate: capturedAt.slice(0, 10),
      });
    },
  },
  // POST /api/stock-transfers
  [PHASE9_STOCK_TRANSFER_KIND]: {
    stream: "stock",
    route: { method: "POST", path: "/api/stock-transfers" },
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      if (!Array.isArray(input.items)) throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
      return phase9StockTransferEnvelope(
        stockTransferEvidence(
          { session: { userId: actor.userId, username: actor.username } },
          { transfer: { id: localRef } },
          {
            companyId: actor.companyId,
            requestId: operationId,
            items: input.items as Array<{ stockItemId: unknown; quantity: unknown }>,
            sourceLocationId: input.sourceLocationId,
            destinationLocationId: input.destinationLocationId,
            effectiveDate: day(input.effectiveDate ?? input.transferDate, businessDayOf(capturedAt)),
            notes: input.notes,
            optional: input.optional,
            allowNegativeInventory: input.allowNegativeInventory,
          }
        )
      );
    },
  },
  // POST /api/stock-items
  [PHASE9_STOCK_ITEM_CREATE_KIND]: {
    stream: "stock",
    route: { method: "POST", path: "/api/stock-items" },
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      return phase9StockItemCreateEnvelope({
        companyId: actor.companyId,
        actorUserId: actor.userId,
        actorUsername: actor.username,
        requestId: operationId,
        businessDate: capturedAt.slice(0, 10),
        localStockItemId: localRef,
        item: {
          active: input.active !== false,
          categoryId: input.categoryId ? positiveId(input.categoryId, "OFFLINE_BROWSER_INPUT_INVALID") : null,
          code: String(input.code ?? "").trim(),
          gradeId: input.gradeId ? positiveId(input.gradeId, "OFFLINE_BROWSER_INPUT_INVALID") : null,
          name: String(input.name ?? "").trim(),
          openingQty: decimalOrNull(input.openingQty),
          openingRate: decimalOrNull(input.openingRate),
          openingValue: decimalOrNull(input.openingValue),
          reorderLevel: decimalOrNull(input.reorderLevel),
          sellingPrice: decimalOrNull(input.sellingPrice),
          stockGroupId: positiveId(input.stockGroupId, "OFFLINE_BROWSER_INPUT_INVALID"),
          uom: String(input.uom ?? "").trim(),
        },
      });
    },
  },
};
