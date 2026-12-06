import { describe, expect, it } from "vitest";
import { retailCatalogHeaderContract } from "@shared/retailCatalogHeaderFilters";
import {
  retailCatalogHeaderOrder,
  retailCatalogHeaderPredicate,
} from "../server/services/retail/retailCatalogHeaderQuery";

describe("Retail catalog server header query", () => {
  it("accepts only the allowlisted Product field and binds literal punctuation", () => {
    expect(retailCatalogHeaderContract.parse('{"filters":{},"sort":{"field":"cost","direction":"asc"}}')).toBeNull();
    const headers = retailCatalogHeaderContract.parse(
      '{"filters":{},"conditions":{"product":{"operator":"contains","value":"50%_\\\\"}}}'
    )!;
    const values: unknown[] = [];
    const sql = retailCatalogHeaderPredicate(headers, (value) => {
      values.push(value);
      return `$${values.length}`;
    });
    expect(sql).toContain("POSITION($1 IN LOWER");
    expect(values).toEqual(["50%_\\"]);
    expect(sql).not.toContain("LIKE");
  });

  it("keeps deterministic ID ties for either Product direction", () => {
    const headers = retailCatalogHeaderContract.parse('{"filters":{},"sort":{"field":"product","direction":"desc"}}')!;
    expect(retailCatalogHeaderOrder(headers, "p.id DESC")).toMatch(/DESC NULLS LAST, p\.id ASC$/);
  });
});
