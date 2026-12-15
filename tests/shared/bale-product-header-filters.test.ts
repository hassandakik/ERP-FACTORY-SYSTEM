import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";
import { activeBaleProductColumns, hiddenBaleProductColumns } from "@/pages/baleproducts/baleProductColumnHeaders";
import type { FactoryBaleProduct } from "@shared/schema";
import { defined } from "@shared/defined";

type BaleProductRow = FactoryBaleProduct & { filterCategory?: string };

function product(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    companyId: 7,
    articleCode: `HMD${String(id).padStart(5, "0")}`,
    code: `HMD${String(id).padStart(5, "0")}`,
    name: `Product ${id}`,
    nameAr: id === 530 ? "آخر منتج" : null,
    filterCategory: id % 2 ? "Clothing" : undefined,
    source: id % 3 ? "Europe" : null,
    weightPerBaleKg: String(40 + (id % 5)),
    productionPrice: String(id - 300),
    sellingPrice: String(id + 10),
    active: true,
    ...overrides,
  } as BaleProductRow;
}

describe("Factory Bale Products header filters", () => {
  it("matches and sorts across the complete loaded active catalog, including late and signed values", () => {
    const rows = Array.from({ length: 530 }, (_, index) => product(index + 1));
    const query = defined(
      activeBaleProductColumns.contract.parse(
        JSON.stringify({
          filters: {},
          conditions: {
            nameAr: { operator: "equals", value: "آخر منتج" },
            productionPrice: { operator: "gte", value: "0" },
          },
          sort: { field: "sellingPrice", direction: "desc" },
        })
      ),
      "query"
    );
    const result = applyLoadedColumnHeaders(
      rows,
      query,
      activeBaleProductColumns.values,
      activeBaleProductColumns.kinds
    );
    expect(result.map((row) => row.id)).toEqual([530]);
  });

  it("keeps blanks distinct in the hidden table", () => {
    const rows = [
      product(1, { active: false, filterCategory: undefined }),
      product(2, { active: false, filterCategory: "Home" }),
    ];
    const query = {
      ...hiddenBaleProductColumns.contract.empty,
      filters: { category: { mode: "include" as const, values: [null] } },
    };
    expect(
      applyLoadedColumnHeaders(rows, query, hiddenBaleProductColumns.values, hiddenBaleProductColumns.kinds).map(
        (row) => row.id
      )
    ).toEqual([1]);
  });
});
