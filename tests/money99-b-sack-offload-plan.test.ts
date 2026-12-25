/** Planning a sack offload: a sack whose pieces, value or earlier offloads do not add up is never moved. */
import { describe, expect, it } from "vitest";
import { allocateRetailSackCost } from "../server/services/retail/retail-sack-custody/retailSackCostAllocation.mjs";
import {
  planSackOffload,
  type OffloadRange,
  type OffloadSource,
} from "../server/services/retail/retail-sack-custody/retailSackOffloadPlan.mjs";

const SACK = 7;
const SHOP = 1;
const MAIN = 2;
const SHIRT = 101;

/** One sack of 10 shirts and 5 trousers worth 30.00, all still at the shop. */
function sack(change: Partial<OffloadSource> = {}, second: Partial<OffloadRange> = {}): OffloadSource {
  const lines = [
    { rowNumber: 2, quantity: 10 },
    { rowNumber: 3, quantity: 5 },
  ];
  const allocation = allocateRetailSackCost("30", lines);
  const range = (rowNumber: number, variantId: number, quantity: number): OffloadRange => ({
    sackId: SACK,
    rowNumber,
    variantId,
    barcode: `B${rowNumber}`,
    locationId: SHOP,
    offset: 0,
    quantity,
    status: "receiving",
  });
  return {
    locationId: SHOP,
    quantity: allocation.quantity,
    baseTotal: allocation.totalCost,
    allocation,
    batches: [range(2, SHIRT, 10), { ...range(3, 102, 5), ...second }],
    ...change,
  };
}

const all = { mode: "all" } as const;
const some = (...quantities: number[]) => ({
  mode: "partial" as const,
  lines: quantities.map((quantity) => ({ variantId: SHIRT, quantity })),
});

function afterPartial() {
  const source = sack();
  const plan = planSackOffload(SACK, source, MAIN, some(4));
  return {
    ...source,
    batches: plan.batches,
    offloadState: {
      destinationLocationId: MAIN,
      sourceAccountId: 10,
      destinationAccountId: 11,
      quantity: plan.cumulativeQuantity,
      exactValue: plan.cumulativeValue,
      bookedValue: plan.cumulativeBookedValue,
    },
  };
}

describe("planning a sack offload", () => {
  it("moves what is left at exactly the value that was left", () => {
    expect(planSackOffload(SACK, afterPartial(), MAIN, all)).toMatchObject({
      movedQuantity: 11,
      movedValue: "22.000000",
      remainingQuantity: 0,
      cumulativeBookedValue: "30.00",
    });
  });

  it.each([
    ["two rows of the same item carry different barcodes", sack({}, { variantId: SHIRT }), /Ambiguous sack variant/],
    ["the pieces are worth another total than the sack", sack({ baseTotal: "31.000000" }), /does not reconcile/],
    ["the sack counts more pieces than its rows", sack({ quantity: 16 }), /does not reconcile/],
  ])("refuses when %s", (_, source, refusal) => {
    expect(() => planSackOffload(SACK, source, MAIN, all)).toThrow(refusal);
  });

  it("refuses to move a sack to where it already is, or to a second destination", () => {
    expect(() => planSackOffload(SACK, sack(), SHOP, all)).toThrow(/different destination/);
    expect(() => planSackOffload(SACK, afterPartial(), 3, all)).toThrow(/already has a main offload destination/);
  });

  it("refuses a repeated or empty line and more pieces than were received", () => {
    expect(() => planSackOffload(SACK, sack(), MAIN, some(4, 4))).toThrow(/Invalid or duplicate offload variant/);
    expect(() => planSackOffload(SACK, sack(), MAIN, some(0))).toThrow(/Invalid or duplicate offload variant/);
    expect(() => planSackOffload(SACK, sack(), MAIN, some(11))).toThrow(/Insufficient matching/);
  });

  it("refuses when the saved history values the moved pieces differently", () => {
    const moved = afterPartial();
    const changed = { ...moved, offloadState: { ...moved.offloadState, bookedValue: "9.00" } };
    expect(() => planSackOffload(SACK, changed, MAIN, all)).toThrow(/history does not reconcile/);
  });
});
