/**
 * The closed-period POS correction rules refuse every history or request they
 * cannot reconcile exactly: unreadable amounts, ambiguous originals, repeated
 * corrections, over-reversals, cancelled items that keep value, stock edits on
 * legacy cost, precision beyond the ledger, and totals that round to zero.
 */
import { describe, expect, it } from "vitest";
import {
  buildClosedPosPriceState,
  planClosedPosPriceCorrection,
  ClosedPosPriceError,
} from "../shared/closedPosPriceCorrection";
import {
  buildClosedSaleState,
  closedSaleReturnValue,
  planClosedSaleCorrection,
  type ClosedSaleDelta,
  type ClosedSaleLine,
} from "../shared/closedPosSaleCorrection";

const refuses = (run: () => unknown, message: string | RegExp) => {
  expect(run).toThrow(ClosedPosPriceError);
  expect(run).toThrow(message);
};

/** A stored quantity that is not a decimal string, as a corrupted row would carry. */
const unreadableQuantity: unknown = {};

describe("closed POS price correction refusals", () => {
  const original = [{ id: 1, stockItemId: 5, quantity: "2", sellingPrice: "10", totalSales: "20.00" }];
  const evidence = (overrides: Record<string, unknown> = {}) => ({
    voucherId: 90,
    stockItemId: 5,
    sellingPrice: "12",
    totalSales: "4.00",
    ...overrides,
  });

  it("refuses unreadable, repeated or non-positive originals", () => {
    refuses(
      () => buildClosedPosPriceState([{ ...original[0], quantity: unreadableQuantity as string }], []),
      "Invalid original quantity"
    );
    refuses(() => buildClosedPosPriceState([{ ...original[0], quantity: "abc" }], []), "Invalid original quantity");
    refuses(() => buildClosedPosPriceState([...original, { ...original[0], id: 2 }], []), /Repeated stock item/);
    refuses(
      () => buildClosedPosPriceState([{ ...original[0], totalSales: "0" }], []),
      "Original sale total must be positive"
    );
    refuses(() => buildClosedPosPriceState([], []), "No original sale lines");
  });

  it("refuses correction history it cannot attribute or that empties the sale", () => {
    refuses(() => buildClosedPosPriceState(original, [evidence({ stockItemId: 6 })]), "Ambiguous correction history");
    refuses(() => buildClosedPosPriceState(original, [evidence(), evidence()]), "Ambiguous correction history");
    refuses(
      () => buildClosedPosPriceState(original, [evidence({ totalSales: "-20.00" })]),
      "Invalid corrected sale total"
    );
    expect(buildClosedPosPriceState(original, [evidence()])).toMatchObject({ revision: 90, total: "24.00" });
  });

  it("refuses stock-changing, rounded-away and offsetting price edits", () => {
    const state = buildClosedPosPriceState(
      [...original, { id: 2, stockItemId: 6, quantity: "1", sellingPrice: "5", totalSales: "5.00" }],
      []
    );
    const same = { id: 2, stockItemId: 6, quantity: "1", sellingPrice: "5" };
    refuses(() => planClosedPosPriceCorrection(state, [original[0]]), /reviewed reversal/);
    refuses(() => planClosedPosPriceCorrection(state, [{ ...original[0], id: 9 }, same]), /reviewed reversal/);
    refuses(
      () => planClosedPosPriceCorrection(state, [{ ...original[0], sellingPrice: "0.0000004" }, same]),
      "Selling price rounds to zero"
    );
    refuses(
      () =>
        planClosedPosPriceCorrection(state, [
          { ...original[0], sellingPrice: "12.5" },
          { ...same, sellingPrice: "0" },
        ]),
      "Invalid selling price"
    );
    refuses(
      () =>
        planClosedPosPriceCorrection(state, [
          { ...original[0], sellingPrice: "12.5" },
          { ...same, sellingPrice: "0.000001" },
        ]),
      /Offsetting item price changes/
    );
  });
});

describe("closed POS sale correction refusals", () => {
  const line = (overrides: Partial<ClosedSaleLine> = {}): ClosedSaleLine => ({
    id: 1,
    stockItemId: 5,
    quantity: "2",
    sellingPrice: "10",
    totalSales: "20.00",
    totalCost: "8.00",
    valueMoved: "8.00",
    ...overrides,
  });
  const delta = (overrides: Partial<ClosedSaleDelta> = {}): ClosedSaleDelta => ({
    ...line({ quantity: "0", totalSales: "0", totalCost: "0", valueMoved: "0" }),
    voucherId: 90,
    ...overrides,
  });

  it("refuses unreadable or ambiguous originals", () => {
    const missingQuantity: unknown = null;
    refuses(
      () => buildClosedSaleState([line({ quantity: missingQuantity as string })], []),
      "Invalid original quantity"
    );
    refuses(() => buildClosedSaleState([line({ quantity: "Infinity" })], []), "Invalid original quantity");
    refuses(() => buildClosedSaleState([line(), line({ id: 2 })], []), "Ambiguous original sale");
    refuses(() => buildClosedSaleState([line({ quantity: "0" })], []), "Ambiguous original sale");
    refuses(() => buildClosedSaleState([line({ totalSales: "0" })], []), "Ambiguous original sale");
    refuses(() => buildClosedSaleState([], []), "No original sale lines");
  });

  it("refuses repeated, over-reversing and value-keeping corrections", () => {
    refuses(() => buildClosedSaleState([line()], [delta(), delta({ id: 2 })]), "Repeated correction item");
    refuses(
      () => buildClosedSaleState([line()], [delta({ quantity: "-3", totalSales: "-30" })]),
      /over-reverse the sale/
    );
    refuses(
      () => buildClosedSaleState([line()], [delta({ quantity: "-2", totalSales: "-19", valueMoved: "-8" })]),
      "A cancelled item retains financial value"
    );
    refuses(
      () =>
        buildClosedSaleState(
          [line()],
          [delta({ quantity: "-2", totalSales: "-20", totalCost: "-7", valueMoved: "-8" })]
        ),
      "A cancelled item retains financial value"
    );
    refuses(
      () =>
        buildClosedSaleState(
          [line()],
          [delta({ quantity: "-2", totalSales: "-20", totalCost: "-8", valueMoved: "-7" })]
        ),
      "A cancelled item retains financial value"
    );
    refuses(() => buildClosedSaleState([line()], [delta({ totalSales: "-20" })]), /must have positive revenue/);
    refuses(() => buildClosedSaleState([line()], [delta({ valueMoved: null })]), "Missing exact correction cost");
  });

  it("keeps legacy cost lines out of stock corrections", () => {
    const legacy = line({ valueMoved: null });
    refuses(
      () => buildClosedSaleState([legacy], [delta({ quantity: "1", totalSales: "10" })]),
      /Legacy cost must be reviewed/
    );
    refuses(() => buildClosedSaleState([legacy], [delta({ valueMoved: "1.00" })]), /Legacy cost must be reviewed/);
    const repriced = buildClosedSaleState(
      [legacy],
      [delta({ totalSales: "4.00", valueMoved: null, sellingPrice: "12" })]
    );
    expect(repriced.lines[0]).toMatchObject({ valueMoved: null, totalSales: "24.00", sellingPrice: "12.000000" });
  });

  it("adds a new item from a correction and fully cancels another", () => {
    const state = buildClosedSaleState(
      [line()],
      [
        delta({ quantity: "-2", totalSales: "-20", totalCost: "-8", valueMoved: "-8", voucherId: 91 }),
        delta({
          id: 7,
          stockItemId: 6,
          quantity: "1",
          totalSales: "5",
          totalCost: "2",
          valueMoved: "2",
          voucherId: 92,
          stockItemName: "Socks",
        }),
      ]
    );
    expect(state).toMatchObject({ revision: 92, total: "5.00", cancelled: false });
    expect(state.lines).toEqual([expect.objectContaining({ id: 7, stockItemId: 6, stockItemName: "Socks" })]);
  });

  it("refuses requested corrections it cannot price exactly", () => {
    const state = buildClosedSaleState([line()], []);
    const want = { id: 1, stockItemId: 5, quantity: "2", sellingPrice: "10" };
    refuses(() => planClosedSaleCorrection(state, [{ ...want, stockItemId: "x" }]), "Invalid stock item");
    refuses(() => planClosedSaleCorrection(state, [{ ...want, stockItemId: 0 }]), "Invalid stock item");
    refuses(() => planClosedSaleCorrection(state, [want, want]), "Duplicate stock item in corrected sale");
    refuses(() => planClosedSaleCorrection(state, [{ ...want, id: 3 }]), "Reload the corrected sale");
    refuses(() => planClosedSaleCorrection(state, [{ ...want, quantity: "0" }]), /invalid value or precision/);
    refuses(() => planClosedSaleCorrection(state, [{ ...want, sellingPrice: "-1" }]), /invalid value or precision/);
    refuses(() => planClosedSaleCorrection(state, [{ ...want, quantity: "1.0005" }]), /invalid value or precision/);
    refuses(
      () => planClosedSaleCorrection(state, [{ ...want, sellingPrice: "1.0000005" }]),
      /invalid value or precision/
    );
    refuses(
      () => planClosedSaleCorrection(state, [{ ...want, quantity: "0.001", sellingPrice: "0.000001" }]),
      "Corrected item total rounds to zero"
    );
    const cancelled = buildClosedSaleState(
      [line()],
      [delta({ quantity: "-2", totalSales: "-20", totalCost: "-8", valueMoved: "-8" })]
    );
    expect(cancelled.cancelled).toBe(true);
    refuses(() => planClosedSaleCorrection(cancelled, [want]), /Cancelled sale cannot be edited/);
    expect(planClosedSaleCorrection(cancelled, [])).toMatchObject({ total: "0.00", changed: false });
  });

  it("plans an unchanged retry as no change and a removed item as a full reversal", () => {
    const state = buildClosedSaleState([line(), line({ id: 2, stockItemId: 6, totalSales: "20.00" })], []);
    expect(
      planClosedSaleCorrection(state, [
        { stockItemId: 5, quantity: "2", sellingPrice: "10" },
        { stockItemId: 6, quantity: "2", sellingPrice: "10" },
      ])
    ).toMatchObject({ changed: false, delta: "0.00" });
    const removed = planClosedSaleCorrection(state, [{ stockItemId: 5, quantity: "2", sellingPrice: "10" }]);
    expect(removed).toMatchObject({ changed: true, delta: "-20.00", total: "20.00" });
    expect(removed.lines[1]).toMatchObject({ stockItemId: 6, quantity: "0.000", quantityDelta: "-2.000" });
  });

  it("returns exact historical cost and refuses a return it cannot value", () => {
    expect(closedSaleReturnValue("2", "2", "8.01")).toBe("8.01");
    expect(closedSaleReturnValue("1", "3", "10.00")).toBe("3.33");
    refuses(() => closedSaleReturnValue("3", "2", "8"), /requires review/);
    refuses(() => closedSaleReturnValue("0", "2", "8"), /requires review/);
    refuses(() => closedSaleReturnValue("1", "0", "8"), /requires review/);
    refuses(() => closedSaleReturnValue("1", "2", "-1"), /requires review/);
    refuses(() => closedSaleReturnValue("x", "2", "8"), "Invalid return quantity");
  });
});
