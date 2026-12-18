import { describe, expect, it } from "vitest";
import { createColumnHeaderContract } from "../../shared/columnHeaderFilters";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "../../shared/loadedColumnHeaders";
import {
  combinedInventoryContract as combined,
  combinedInventoryKinds,
  combinedInventoryValues,
} from "../../client/src/pages/location-inventory/combinedInventoryColumnFilters";
import type { CombinedStockRow } from "../../client/src/pages/location-inventory/locationInventoryTypes";
import { defined } from "@shared/defined";

const kinds = { name: "text", quantity: "number", eta: "date" } as const;
const contract = createColumnHeaderContract(["name", "quantity", "eta"] as const, kinds);
const values = {
  name: (row: (typeof rows)[number]) => row.name,
  quantity: (row: (typeof rows)[number]) => (row.qty === null ? null : String(row.qty)),
  eta: (row: (typeof rows)[number]) => row.eta,
};
const rows = [
  { name: "10% cotton", qty: 1.2, eta: "2028-02-29" },
  { name: "Cotton 10 other", qty: -4.5, eta: "2028-03-01" },
  { name: "x".repeat(170) + " 10% COTTON", qty: -1.2, eta: "2028-03-01" },
  { name: "10% cotton", qty: null, eta: null },
  { name: "10% cotton", qty: -4.5, eta: "2028-03-01" },
];
const decode = (conditions: Record<string, unknown>) => contract.parse(JSON.stringify({ filters: {}, conditions }));

describe("shared column conditions", () => {
  it("combines literal case-insensitive text with inclusive numbers and leaves the source unchanged", () => {
    const state = defined(
      decode({
        name: { operator: "contains", value: "10% Cotton" },
        quantity: { operator: "between", value: "-4.5", end: "-1.2" },
      }),
      "state"
    );
    expect(
      applyLoadedColumnHeaders(rows, { ...state, sort: { field: "quantity", direction: "asc" } }, values, kinds)
    ).toEqual([rows[4], rows[2]]);
    expect(loadedColumnFacet(rows, state, values, "quantity", kinds)).toEqual(["-4.5", "-1.2", "1.2", null]);
    expect(rows[0].qty).toBe(1.2);
    expect(contract.parse(contract.encode(state))).toEqual(state);
  });

  it("supports exact calendar dates, handles leap days and rejects malformed or reversed values", () => {
    expect(
      applyLoadedColumnHeaders(
        rows,
        defined(
          decode({ eta: { operator: "between", value: "2028-02-29", end: "2028-03-01" } }),
          'decode({ eta: { operator: "be...'
        ),
        values,
        kinds
      )
    ).toEqual(rows.filter((row) => row.eta));
    for (const value of ["2026-02-29", "2028-2-29", "2028-02-29T00:00:00Z", "0000-01-01"]) {
      expect(decode({ eta: { operator: "equals", value } })).toBeNull();
    }
    expect(decode({ eta: { operator: "between", value: "2028-03-01", end: "2028-02-29" } })).toBeNull();
    for (const value of ["5,112.1", " 5", "Infinity", "1e999", "$25", "0x20"]) {
      expect(decode({ quantity: { operator: "equals", value } })).toBeNull();
    }
  });

  it("rejects unapproved fields and operators and prevents ambiguous dual criteria", () => {
    expect(decode({ cost: { operator: "equals", value: "1" } })).toBeNull();
    expect(decode({ name: { operator: "gte", value: "abc" } })).toBeNull();
    expect(
      contract.parse(
        '{"filters":{"name":{"mode":"exclude","values":[]}},"conditions":{"name":{"operator":"equals","value":"X"}}}'
      )
    ).toBeNull();
    const legacy = createColumnHeaderContract(["name"] as const);
    expect(legacy.parse('{"filters":{"name":{"mode":"include","values":["X",null]}}}')).toEqual({
      filters: { name: { mode: "include", values: ["X", null] } },
    });
    expect(legacy.parse('{"filters":{},"conditions":{"name":{"operator":"contains","value":"X"}}}')).toBeNull();
  });

  it("uses the actual combined inventory adapter to match more than 500 distinct names and sort signed decimals", () => {
    const series = Array.from(
      { length: 515 },
      (_, index) =>
        ({
          stockItemId: index + 1,
          stockItemName: `Item ${index + 1} 40kg`,
          totalQty: index - 400 - 0.75,
          categoryName: "Winter",
        }) as CombinedStockRow
    );
    const all = defined(
      combined.parse('{"filters":{},"conditions":{"name":{"operator":"contains","value":"40KG"}}}'),
      "all"
    );
    expect(applyLoadedColumnHeaders(series, all, combinedInventoryValues, combinedInventoryKinds)).toHaveLength(515);
    const state = defined(
      combined.parse(
        '{"filters":{"category":{"mode":"include","values":["Winter"]}},"conditions":{"name":{"operator":"contains","value":"40KG"},"totalQty":{"operator":"between","value":"-10","end":"-1"}},"sort":{"field":"totalQty","direction":"desc"}}'
      ),
      "state"
    );
    const result = applyLoadedColumnHeaders(series, state, combinedInventoryValues, combinedInventoryKinds);
    expect(result.map((row) => row.totalQty)).toEqual([-1.75, -2.75, -3.75, -4.75, -5.75, -6.75, -7.75, -8.75, -9.75]);
    expect(series[0].stockItemId).toBe(1);
  });
});
