import { describe, expect, it } from "vitest";
import {
  encodeStockItemHeaders,
  emptyStockItemHeaders,
  parseStockItemHeaders,
  stockItemHeadersFit,
  type StockItemHeaders,
} from "../shared/stockItemHeaderFilters";
import { loadStockItemsForExport } from "../client/src/pages/stockitems/stockItemsExport";

const selected: StockItemHeaders = {
  filters: { group: { mode: "include", values: ["EG", "AJ"] }, category: { mode: "exclude", values: [null] } },
  sort: { field: "name", direction: "desc" },
};

describe("Excel-style Stock Items column filters", () => {
  it("round trips multiple fields, blanks, and sort", () => {
    expect(parseStockItemHeaders(encodeStockItemHeaders(selected))).toEqual(selected);
    expect(parseStockItemHeaders(undefined)).toEqual(emptyStockItemHeaders);
    expect(parseStockItemHeaders('{"filters":{"name":{"mode":"include","values":[]}}}')).toEqual({
      filters: { name: { mode: "include", values: [] } },
    });
  });

  it("rejects unknown fields, unsupported sort, and oversized selections", () => {
    expect(parseStockItemHeaders('{"filters":{"companyId":{"mode":"include","values":["19"]}}}')).toBeNull();
    expect(parseStockItemHeaders('{"filters":{},"sort":{"field":"name","direction":"desc; select 1"}}')).toBeNull();
    expect(parseStockItemHeaders('{"filters":[],"sort":null}')).toBeNull();
    expect(stockItemHeadersFit({ filters: { name: { mode: "include", values: ["é".repeat(1000)] } } })).toBe(false);
  });

  it("carries the exact column selection and sorting through every export page", async () => {
    const query = encodeStockItemHeaders(selected)!;
    const seen: number[] = [];
    const rows = await loadStockItemsForExport(
      { search: "Blanket", stockGroupId: null, gradeId: null, categoryId: null, headerFilterQuery: query },
      async (input) => {
        const params = new URL(String(input), "https://example.test").searchParams;
        expect(params.get("search")).toBe("Blanket");
        expect(params.get("headerFilters")).toBe(query);
        const page = Number(params.get("page"));
        seen.push(page);
        return Response.json({ data: [{ id: 4 - page }], page, pageSize: 1, total: 3, totalPages: 3 });
      }
    );
    expect(seen).toEqual([1, 2, 3]);
    expect(rows.map((row) => row.id)).toEqual([3, 2, 1]);
  });
});
