import { describe, expect, it } from "vitest";
import { createColumnHeaderContract } from "../../shared/columnHeaderFilters";
import { encodeStockItemHeaders, parseStockItemHeaders } from "../../shared/stockItemHeaderFilters";

describe("column-header filter contracts", () => {
  const tracking = createColumnHeaderContract(["container", "carrier", "status"] as const);
  it("keeps the current Stock Items wire format, blanks and order", () => {
    const original =
      '{"filters":{"category":{"mode":"include","values":["WINTER #1",null]}},"sort":{"field":"name","direction":"desc"}}';
    const parsed = parseStockItemHeaders(original);
    expect(parsed).not.toBeNull();
    if (parsed) expect(encodeStockItemHeaders(parsed)).toBe(original);
  });
  it("rejects fields not declared by the table for filters and sorts", () => {
    expect(tracking.parse('{"filters":{"grade":{"mode":"include","values":["A"]}}}')).toBeNull();
    expect(tracking.parse('{"filters":{},"sort":{"field":"unpublishedCost","direction":"asc"}}')).toBeNull();
    expect(parseStockItemHeaders('{"filters":{"carrier":{"mode":"include","values":["NCA"]}}}')).toBeNull();
  });
  it("preserves blank values, multiple exact selections and independent sorting", () => {
    const value = {
      filters: { carrier: { mode: "include", values: ["NCA", "OTHER", null] } },
      sort: { field: "container", direction: "asc" },
    } as const;
    expect(tracking.parse(JSON.stringify(value))).toEqual(value);
  });
  it("rejects selections that exceed either the count or the encoded URL limit", () => {
    expect(
      tracking.parse(
        JSON.stringify({
          filters: { container: { mode: "include", values: Array.from({ length: 501 }, (_, i) => String(i)) } },
        })
      )
    ).toBeNull();
    expect(
      tracking.parse(JSON.stringify({ filters: { container: { mode: "include", values: ["%".repeat(1600)] } } }))
    ).toBeNull();
  });
  it("rejects unsafe keys even if an adapter accidentally registers one", () => {
    const contract = createColumnHeaderContract(["__proto__", "constructor", "prototype"] as const);
    for (const field of ["__proto__", "constructor", "prototype"]) {
      expect(contract.parse(JSON.stringify({ filters: { [field]: { mode: "include", values: [null] } } }))).toBeNull();
    }
  });
});
