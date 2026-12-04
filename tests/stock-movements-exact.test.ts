/**
 * fetchStockMovements values adjustment lines exactly: producing 3 units at
 * 0.10 is worth 0.3 and consuming 1.1 units at 1.10 is worth 1.21 (the float
 * path reported 0.30000000000000004 and 1.2100000000000002).
 *
 * The posted movement read computes quantity × rate in PostgreSQL numeric and
 * returns the values as text; the mock returns exactly what PostgreSQL returns
 * for those two adjustment lines, so the test covers the conversion to report
 * values without any float arithmetic in between.
 */
import { describe, expect, it, vi } from "vitest";

const execute = vi.hoisted(() =>
  vi.fn(async () => ({
    rows: [
      // production 3 × 0.10
      {
        day: "2026-01-02",
        reference: "ADJ-1",
        kind: "Stock Adjustment",
        voucher_id: 1,
        po_id: null,
        qty: "3",
        cost: "0.300",
        selling: null,
      },
      // consumption 1.1 × 1.10
      {
        day: "2026-01-03",
        reference: "ADJ-2",
        kind: "Stock Adjustment",
        voucher_id: 2,
        po_id: null,
        qty: "-1.1",
        cost: "-1.210",
        selling: null,
      },
    ],
  }))
);

vi.mock("../server/db", () => ({ db: { execute } }));

import { fetchStockMovements } from "../server/routes/inventory-movement/_helpers";

describe("stock movement values", () => {
  it("multiplies adjustment quantity and rate exactly", async () => {
    const rows = await fetchStockMovements(7, 10, null, null, null);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(rows.map((r) => [r.inwardValue, r.outwardQty, r.outwardValue])).toEqual([
      [0.3, 0, 0],
      [0, 1.1, 1.21],
    ]);
    expect(rows.map((r) => [r.inwardRate, r.outwardRate])).toEqual([
      [0.1, 0],
      [0, 1.1],
    ]);
  });
});
