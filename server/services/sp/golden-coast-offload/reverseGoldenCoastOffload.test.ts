import { describe, expect, it } from "vitest";
import { matchGoldenCoastReceiptMovements } from "./reverseGoldenCoastOffload";

type Lot = Parameters<typeof matchGoldenCoastReceiptMovements>[0][number];
type Movement = Parameters<typeof matchGoldenCoastReceiptMovements>[1][number];
const lot = (id: number, qty = "10", remaining = qty, rate = "20"): Lot => ({
  id,
  companyId: 1,
  containerId: 1,
  offloadId: 1,
  containerLineId: id,
  sourceType: "golden_coast_phase8_offload",
  articleCode: "SKU",
  description: "Stock",
  stockItemId: 1,
  locationId: 1,
  qtyIn: qty,
  qtyRemaining: remaining,
  baseUnitCostUsd: rate,
  landedUnitCostUsd: "0",
  finalUnitCostUsd: rate,
  createdAt: new Date(),
});
const receipt = (id: number, qty = "10.000000", rate = "20.000000"): Movement => ({
  id,
  companyId: 1,
  stockItemId: 1,
  locationId: 1,
  quantityDelta: qty,
  unitCost: rate,
  movementKind: "adjustment",
  sourceType: "golden_coast_phase8_offload",
  sourceId: "100",
  idempotencyKey: String(id),
  reversalOfMovementId: null,
  occurredAt: new Date(),
  createdAt: new Date(),
});

describe("Golden Coast exact offload reversal", () => {
  it("links each identical lot to a distinct original movement", () => {
    expect(
      matchGoldenCoastReceiptMovements([lot(1), lot(2)], [receipt(10), receipt(11)]).map(({ receipt }) => receipt.id)
    ).toEqual([10, 11]);
  });
  it("rejects a partially consumed lot, even a fractional difference", () => {
    expect(() => matchGoldenCoastReceiptMovements([lot(1, "10", "9.9999")], [receipt(10)])).toThrow(/consumed/);
  });
  it("rejects missing, extra, or differently costed original movements", () => {
    expect(() => matchGoldenCoastReceiptMovements([lot(1)], [])).toThrow(/verified/);
    expect(() => matchGoldenCoastReceiptMovements([lot(1)], [receipt(10), receipt(11)])).toThrow(/unmatched/);
    expect(() => matchGoldenCoastReceiptMovements([lot(1)], [receipt(10, "10", "21")])).toThrow(/verified/);
  });
});
