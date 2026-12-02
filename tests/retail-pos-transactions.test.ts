/**
 * Retail POS stock arithmetic. Routing and boundaries moved to behavioural
 * tests: tests/retail-pos-boundaries-db.test.ts (legacy endpoint refusal,
 * idempotency uniqueness), tests/ui/retail-pos-entry.test.tsx (POS entry
 * routes, wedge scanner), tests/ui/pos/retail-pos-sale.test.tsx (cashier store
 * lock); sale/return/transfer/cancel retries run in
 * tests/retail-pos-integration.test.ts and
 * tests/retail-pos-inventory-workflow-integration.test.ts.
 */
import { describe, expect, it } from "vitest";
import {
  aggregateRetailCartItems,
  nextRetailReturnQuantity,
  nextRetailSaleQuantity,
  nextRetailTransferQuantities,
  validateRetailReturnQuantity,
} from "../server/services/retail/retailStockMath";
import { RETAIL_STOCK_MOVEMENT_TYPES } from "../shared/schema/retailPos";

describe("Retail POS Wave 2 transaction invariants", () => {
  it("keeps scan → cart → sale → return stock exact for the selected variant", () => {
    const scannedVariantId = 42;
    const cart = aggregateRetailCartItems([
      { variantId: scannedVariantId, quantity: 1 },
      { variantId: scannedVariantId, quantity: 1 },
    ]);

    expect(cart).toEqual([{ variantId: scannedVariantId, quantity: 2 }]);

    const stockBefore = 7;
    const stockAfterSale = nextRetailSaleQuantity(stockBefore, cart[0].quantity, false);
    expect(stockAfterSale).toBe(5);

    const newReturnedQuantity = validateRetailReturnQuantity(2, 0, 2);
    expect(newReturnedQuantity).toBe(2);

    const stockAfterReturn = nextRetailReturnQuantity(stockAfterSale, 2);
    expect(stockAfterReturn).toBe(stockBefore);
  });

  it("blocks unavailable stock unless negative stock is allowed", () => {
    expect(() => nextRetailSaleQuantity(1, 2, false)).toThrow(/Insufficient stock/);
    expect(nextRetailSaleQuantity(1, 2, true)).toBe(-1);
  });

  it("prevents over-returning the same sale item", () => {
    expect(validateRetailReturnQuantity(3, 1, 2)).toBe(3);
    expect(() => validateRetailReturnQuantity(3, 2, 2)).toThrow(/exceeds the remaining sold quantity/);
  });

  it("moves an exact quantity between two locations without changing the total", () => {
    const result = nextRetailTransferQuantities(8, 3, 2, false);
    expect(result).toEqual({ sourceAfter: 6, destinationAfter: 5 });
    expect(result.sourceAfter + result.destinationAfter).toBe(11);
  });

  it("records every required Wave 2 movement category", () => {
    expect(RETAIL_STOCK_MOVEMENT_TYPES).toEqual(
      expect.arrayContaining([
        "sale",
        "return",
        "adjustment",
        "import",
        "transfer_out",
        "transfer_in",
        "cancellation",
        "reversal",
      ])
    );
  });
});
