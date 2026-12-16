import { describe, expect, it } from "vitest";
import { createColumnHeaderContract } from "../../shared/columnHeaderFilters";
import { applyLoadedColumnHeaders, loadedColumnFacet, searchLoadedColumnFacet } from "../../shared/loadedColumnHeaders";
import { defined } from "@shared/defined";

const rows = Array.from({ length: 160 }, (_, i) => ({
  id: i + 1,
  name: i === 9 ? "100% cotton" : `Item ${i + 1}`,
  category: i < 120 ? "Winter" : i < 150 ? "Summer" : null,
}));
const values = {
  name: (row: (typeof rows)[number]) => row.name,
  category: (row: (typeof rows)[number]) => row.category,
};
const contract = createColumnHeaderContract(["name", "category"] as const);

describe("column filters over a complete loaded result", () => {
  it("combines columns and sorts across the entire input without mutating the source", () => {
    const state = defined(
      contract.parse(
        '{"filters":{"category":{"mode":"include","values":["Summer",null]},"name":{"mode":"exclude","values":["Item 159"]}},"sort":{"field":"name","direction":"desc"}}'
      ),
      "state"
    );
    const result = applyLoadedColumnHeaders(rows, state, values);
    expect(result).toHaveLength(39);
    expect(result.slice(0, 3).map((row) => row.id)).toEqual([160, 158, 157]);
    expect(rows[0].id).toBe(1);
  });

  it("runs each picker against the other columns, and paginates all matching options", () => {
    const state = defined(
      contract.parse(
        '{"filters":{"name":{"mode":"include","values":["Item 1"]},"category":{"mode":"include","values":["Winter"]}}}'
      ),
      "state"
    );
    const names = loadedColumnFacet(rows, state, values, "name");
    expect(searchLoadedColumnFacet(names, "item", 0)).toMatchObject({ nextOffset: 75 });
    expect(searchLoadedColumnFacet(names, "item", 75).values).toHaveLength(44);
    expect(searchLoadedColumnFacet(names, "%", 0).values).toEqual(["100% cotton"]);
    expect(loadedColumnFacet(rows, state, values, "category")).toEqual(["Winter"]);
  });

  it("distinguishes blank values from no selection", () => {
    const blank = defined(contract.parse('{"filters":{"category":{"mode":"include","values":[null]}}}'), "blank");
    const none = defined(contract.parse('{"filters":{"category":{"mode":"include","values":[]}}}'), "none");
    expect(applyLoadedColumnHeaders(rows, blank, values).map((row) => row.id)).toEqual([
      151, 152, 153, 154, 155, 156, 157, 158, 159, 160,
    ]);
    expect(applyLoadedColumnHeaders(rows, none, values)).toEqual([]);
    expect(loadedColumnFacet(rows, blank, values, "category")).toEqual(["Summer", "Winter", null]);
  });
});
