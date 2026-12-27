import { describe, expect, it } from "vitest";
import { retailCatalogHeaderContract } from "@shared/retailCatalogHeaderFilters";
import {
  retailCatalogHeaderExpression,
  retailCatalogHeaderOrder,
  retailCatalogHeaderPredicate,
} from "../server/services/retail/retailCatalogHeaderQuery";
import type { CatalogQuery } from "../server/services/retail-fashion/retailCatalogFilters";
import { defined } from "@shared/defined";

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
    const headers = defined(
      retailCatalogHeaderContract.parse(
        '{"filters":{},"conditions":{"product":{"operator":"contains","value":"50%_\\\\"}}}'
      ),
      "headers"
    );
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
    for (const [operator, symbol] of [
      ["gt", ">"],
      ["lt", "<"],
    ] as const) {
      const headers = defined(
        retailCatalogHeaderContract.parse(
          JSON.stringify({
            filters: {},
            conditions: { variants: { operator, value: "3" } },
          })
        ),
        "headers"
      );
      const values: unknown[] = [];
      const sql = retailCatalogHeaderPredicate(headers, query, (value) => "$" + values.push(value));
      expect(sql).toContain(" " + symbol + " $" + values.length);
      expect(values.at(-1)).toBe(3);
    }
  });

  it("keeps blank rows when excluding only named locations", () => {
    const headers = defined(
      retailCatalogHeaderContract.parse(
        JSON.stringify({
          filters: { location: { mode: "exclude", values: ["Warehouse"] } },
        })
      ),
      "headers"
    );
    const values: unknown[] = [];
    const predicate = retailCatalogHeaderPredicate(headers, query, (value) => "$" + values.push(value));
    expect(predicate).toMatch(/^NOT COALESCE\(/);
    expect(predicate).toMatch(/, FALSE\)$/);
    expect(values.at(-1)).toBe("Warehouse");
    const withBlank = defined(
      retailCatalogHeaderContract.parse(
        JSON.stringify({
          filters: { location: { mode: "exclude", values: ["Warehouse", null] } },
        })
      ),
      "withBlank"
    );
    const blankPredicate = retailCatalogHeaderPredicate(withBlank, query, () => "$1");
    expect(blankPredicate).toContain("IS NULL");
  });

  it("keeps deterministic ID ties for either Product direction", () => {
    const headers = defined(
      retailCatalogHeaderContract.parse('{"filters":{},"sort":{"field":"product","direction":"desc"}}'),
      "headers"
    );
    expect(retailCatalogHeaderOrder(headers, query, () => "$1", "p.id DESC")).toMatch(/DESC NULLS LAST, p\.id ASC$/);
  });
});

describe("Selling-price ranges and location scope", () => {
  it("uses the same matching variants for numeric price aggregates", () => {
    const values: unknown[] = [];
    const scoped = { ...query, allowedLocationIds: [7, 8] };
    const bind = (value: unknown) => {
      values.push(value);
      return `$${values.length}`;
    };
    expect(retailCatalogHeaderExpression("minSellingPrice", scoped, bind)).toContain(
      "MIN(COALESCE(match_variant.selling_price, 0))"
    );
    expect(retailCatalogHeaderExpression("maxSellingPrice", scoped, bind)).toContain(
      "MAX(COALESCE(match_variant.selling_price, 0))"
    );
    expect(values).toEqual([
      [7, 8],
      [7, 8],
    ]);
    expect(
      retailCatalogHeaderContract.parse('{"filters":{},"sort":{"field":"minSellingPrice","direction":"asc"}}')
    ).not.toBeNull();
    expect(retailCatalogHeaderExpression("units", scoped, bind)).toContain("header_inventory.location_id = ANY(");
  });
});
