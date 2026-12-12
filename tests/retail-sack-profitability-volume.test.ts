import { expect, it } from "vitest";
import { projectSackProfitability } from "../server/services/retail/read-sack-profitability/sackProfitabilityProjection";
import { sackProfitabilityQuerySchema } from "../server/services/retail/read-sack-profitability/sackProfitabilityFilters";

it("keeps all 5,100 uploaded rows in the report and export, without expanding a large physical range", () => {
  const lines = Array.from({ length: 5100 }, (_, i) => {
    const quantity = i === 0 ? 50000 : 1;
    return {
      rowNumber: i + 2,
      quantity,
      unitCostFloor: "0.010000",
      higherCostQuantity: 0,
      totalCost: (quantity / 100).toFixed(6),
    };
  });
  const quantity = 55099,
    baseTotal = "550.990000";
  const metadata = {
    status: "submitted",
    version: 1,
    supplierId: 1,
    locationId: 2,
    sackReference: "W-FOX",
    baseTotal,
    quantity,
    allocation: { quantity, totalCost: baseTotal, lines },
    contents: lines.map((l) => ({
      rowNumber: l.rowNumber,
      name: "Coat " + l.rowNumber,
      quantity: l.quantity,
      category: "Winter",
      sellingPrice: 5,
    })),
    batches: lines.map((l) => ({
      sackId: 1,
      rowNumber: l.rowNumber,
      variantId: l.rowNumber,
      barcode: "SACK-" + l.rowNumber,
      locationId: 2,
      offset: 0,
      quantity: l.quantity,
      status: "receiving",
    })),
  };
  const snapshot = {
    sacks: [{ id: 1, importDate: "2026-12-04", supplierName: "Supplier A", metadata }],
    events: new Map(),
    losses: [],
    sales: [],
    names: new Map([[2, "Receiving"]]),
  };
  const query = sackProfitabilityQuerySchema.parse({
    sackId: 1,
    itemOffset: 5099,
    itemLimit: 10,
  });
  const paged = projectSackProfitability(snapshot, query, false);
  expect(paged.itemTotal).toBe(5100);
  expect(paged.items).toHaveLength(1);
  expect(paged.summary).toMatchObject({
    originalCost: "550.99",
    remainingCost: "550.99",
    remainingQuantity: 55099,
  });
  const full = projectSackProfitability(snapshot, query, true);
  expect(full.items).toHaveLength(5100);
  expect(full.summary).toEqual(paged.summary);
  expect(full.items[0]).toMatchObject({
    originalQuantity: 50000,
    remainingCost: "500.00",
  });
});
