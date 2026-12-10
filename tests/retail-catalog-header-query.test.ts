import { describe, expect, it } from "vitest";
import { retailCatalogHeaderContract } from "@shared/retailCatalogHeaderFilters";
import {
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

  it("uses strict numeric comparisons rather than inclusive bounds", () => {
    for (const [operator, symbol] of [["gt", ">"], ["lt", "<"]] as const) {
      const headers = retailCatalogHeaderContract.parse(JSON.stringify({
        filters: {}, conditions: { variants: { operator, value: "3" } },
      }))!;
      const values: unknown[] = [];
      const sql = retailCatalogHeaderPredicate(headers, query, (value) => "$" + values.push(value));
      expect(sql).toContain(" " + symbol + " $" + values.length);
      expect(values.at(-1)).toBe(3);
    }
  });

  it("keeps deterministic ID ties for either Product direction", () => {
    const headers = retailCatalogHeaderContract.parse('{"filters":{},"sort":{"field":"product","direction":"desc"}}')!;
    expect(retailCatalogHeaderOrder(headers, query, () => "$1", "p.id DESC")).toMatch(/DESC NULLS LAST, p\.id ASC$/);
  });
});
