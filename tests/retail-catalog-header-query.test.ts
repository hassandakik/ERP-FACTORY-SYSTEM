import { describe, expect, it } from "vitest";
import { retailCatalogHeaderContract } from "@shared/retailCatalogHeaderFilters";
import {
  retailCatalogHeaderExpression,
  retailCatalogHeaderOrder,
  retailCatalogHeaderPredicate,
} from "../server/services/retail/retailCatalogHeaderQuery";
import type { CatalogQuery } from "../server/routes/buildCatalogWhere";

const query = {
  search: "",
  noBrand: false,
  color: "",
  size: "",
  category: "",
  archived: "exclude",
  stockStatus: "all",
  photoStatus: "all",
  priceStatus: "all",
  sort: "brand",
  page: 1,
  pageSize: 60,
} satisfies CatalogQuery;

describe("Retail catalog server header query", () => {
  it("accepts only the allowlisted Product field and binds literal punctuation", () => {
    expect(retailCatalogHeaderContract.parse('{"filters":{},"sort":{"field":"cost","direction":"asc"}}')).toBeNull();
    const headers = retailCatalogHeaderContract.parse(
      '{"filters":{},"conditions":{"product":{"operator":"contains","value":"50%_\\\\"}}}'
    )!;
    const values: unknown[] = [];
    const sql = retailCatalogHeaderPredicate(headers, query, (value) => {
      values.push(value);
      return `$${values.length}`;
    });
    expect(sql).toContain("POSITION($1 IN LOWER");
    expect(values).toEqual(["50%_\\"]);
    expect(sql).not.toContain("LIKE");
  });

  it("keeps deterministic ID ties for either Product direction", () => {
    const headers = retailCatalogHeaderContract.parse('{"filters":{},"sort":{"field":"product","direction":"desc"}}')!;
    expect(retailCatalogHeaderOrder(headers, query, () => "$1", "p.id DESC")).toMatch(/DESC NULLS LAST, p\.id ASC$/);
  });
});

describe("Selling-price ranges and location scope", () => {
  it("uses the same matching variants for numeric price aggregates", () => {
    const values: unknown[] = [];
    const scoped = { ...query, allowedLocationIds: [7, 8] };
    const bind = (value: unknown) => { values.push(value); return `$${values.length}`; };
    expect(retailCatalogHeaderExpression("minSellingPrice", scoped, bind)).toContain("MIN(COALESCE(match_variant.selling_price, 0))");
    expect(retailCatalogHeaderExpression("maxSellingPrice", scoped, bind)).toContain("MAX(COALESCE(match_variant.selling_price, 0))");
    expect(values).toEqual([[7, 8], [7, 8]]);
    expect(retailCatalogHeaderContract.parse('{"filters":{},"sort":{"field":"minSellingPrice","direction":"asc"}}')).not.toBeNull();
    expect(retailCatalogHeaderExpression("units", scoped, bind)).toContain("header_inventory.location_id = ANY(");
  });
});
