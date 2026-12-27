import { expect, it } from "vitest";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";
import {
  factoryOwnedInventoryColumns,
  type FactoryOwnedInventoryField,
} from "@/pages/factory/factory-location-inventory/ownedInventoryHeaderFilters";
import type { FactoryBaleProduct } from "@/pages/factory/factory-location-inventory/types";

function product(id: number, baleCount: number, loadingCount: number): FactoryBaleProduct {
  return {
    productId: id,
    articleCode: `A${id}`,
    productName: `Original ${id}`,
    baleCount,
    loadingCount,
    quantity: baleCount,
    category: null,
    categoryId: null,
    totalWeight: 42.125,
    totalCost: 399,
    productionPrice: 399,
    sellingPrice: "457",
  };
}

it("filters by the displayed MHD name and the existing net bale count, not raw quantity", () => {
  const columns = factoryOwnedInventoryColumns((code, original) => (code === "A540" ? "Renamed product" : original));
  const rows = Array.from({ length: 539 }, (_, i) => product(i + 1, 1, 0)).concat([product(540, 5, 2)]);
  expect(
    applyLoadedColumnHeaders<FactoryBaleProduct, FactoryOwnedInventoryField>(
      rows,
      {
        filters: {},
        conditions: { product: { operator: "contains", value: "renamed" }, bales: { operator: "equals", value: "3" } },
      },
      columns.values,
      columns.kinds
    ).map((row) => row.productId)
  ).toEqual([540]);
  expect(rows[539].productionPrice).toBe(399);
});

it("uses numeric KG ordering and distinguishes a blank category from visible text", () => {
  const columns = factoryOwnedInventoryColumns((_, original) => original);
  const rows = [
    product(1, 2, 0),
    { ...product(2, 1, 0), totalWeight: 5 },
    { ...product(3, 4, 0), totalWeight: 2, category: "Wipers" },
  ];
  expect(
    applyLoadedColumnHeaders<FactoryBaleProduct, FactoryOwnedInventoryField>(
      rows,
      { filters: { category: { mode: "include", values: [null] } }, sort: { field: "total_kg", direction: "asc" } },
      columns.values,
      columns.kinds
    ).map((row) => row.productId)
  ).toEqual([2, 1]);
});
