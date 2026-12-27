import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import {
  type CatalogQuery,
  buildCatalogVariantPredicate,
} from "../server/services/retail-fashion/retailCatalogFilters";
import {
  retailCatalogHeaderExpression,
  retailCatalogHeaderOrder,
  retailCatalogHeaderPredicate,
} from "../server/services/retail/retailCatalogHeaderQuery";
import {
  historyHeaderOrder,
  historyHeaderPredicate,
  validHistoryTimeZone,
} from "../server/routes/pos/retailSalesHistoryHeaderQuery";

const query: CatalogQuery = {
  search: "",
  noBrand: false,
  color: "",
  size: "",
  category: "",
  archived: "exclude",
  stockStatus: "all",
  page: 3,
  pageSize: 60,
};
function bindings() {
  const values: unknown[] = [];
  return { values, bind: (value: unknown) => "$" + values.push(value) };
}

describe("Retail catalog filters on a restored inventory page", () => {
  it.each(["units", "location"] as const)("keeps %s limited to the assigned locations", (field) => {
    const scoped = bindings();
    const expression = retailCatalogHeaderExpression(field, { ...query, allowedLocationIds: [7, 9] }, scoped.bind);
    expect(expression).toContain("match_variant.company_id = p.company_id");
    expect(expression).toContain("scoped_inventory.location_id = ANY(");
    expect(expression).toContain("location_id = ANY($2::int[])");
    expect(scoped.values).toEqual([
      [7, 9],
      [7, 9],
    ]);
    const single = bindings();
    expect(retailCatalogHeaderExpression(field, { ...query, locationId: 7 }, single.bind)).toContain(
      "location_id = $2"
    );
    expect(single.values).toEqual([7, 7]);
    expect(retailCatalogHeaderExpression(field, query, bindings().bind)).not.toContain("location_id = ANY");
  });
  it.each([
    ["minSellingPrice", "MIN("],
    ["maxSellingPrice", "MAX("],
    ["variants", "COUNT(*)"],
  ] as const)("sorts %s with a stable product tie-breaker", (field, aggregate) => {
    const order = retailCatalogHeaderOrder(
      { filters: {}, sort: { field, direction: "desc" } },
      query,
      bindings().bind,
      "fallback"
    );
    expect(order).toContain(aggregate);
    expect(order).toMatch(/DESC NULLS LAST, p.id ASC$/);
  });
  it("retains a case-insensitive product sort and the default order when cleared", () => {
    expect(
      retailCatalogHeaderOrder(
        { filters: {}, sort: { field: "product", direction: "asc" } },
        query,
        bindings().bind,
        "p.id"
      )
    ).toMatch(/^LOWER.* ASC NULLS LAST, p.id ASC$/);
    expect(retailCatalogHeaderOrder({ filters: {} }, query, bindings().bind, "p.id")).toBe("p.id");
  });
  it("omits the active facet without dropping the other selections", () => {
    const headers = {
      filters: {
        product: { mode: "exclude" as const, values: [null, "Sample"] },
        variants: { mode: "include" as const, values: [null] },
      },
    };
    const { values, bind } = bindings();
    expect(retailCatalogHeaderPredicate(headers, query, bind, "variants")).toMatch(/NOT COALESCE.*IS NULL/s);
    expect(values).toEqual(["Sample"]);
    expect(retailCatalogHeaderPredicate(headers, query, bind, "product")).toContain("FALSE OR");
    expect(retailCatalogHeaderPredicate({ filters: {} }, query, bind)).toBeNull();
  });
  it.each(["in", "out", "low"] as const)("retains %s stock scope across location changes", (stockStatus) => {
    for (const location of [{ locationId: 9 }, { allowedLocationIds: [7, 9] }, {}]) {
      const { values, bind } = bindings();
      const predicate = buildCatalogVariantPredicate(
        { ...query, ...location, stockStatus, search: "QA-2", color: "blue", size: "M" },
        bind
      );
      expect(predicate).toContain("match_variant.active = true");
      expect(predicate).not.toContain("QA-2");
      expect(values).toEqual(expect.arrayContaining(["QA-2", "blue", "M"]));
      if (location.locationId) expect(values.filter((v) => v === 9)).toHaveLength(2);
      else if (location.allowedLocationIds)
        expect(values.filter(Array.isArray)).toEqual([
          [7, 9],
          [7, 9],
        ]);
      else expect(predicate).not.toContain("location_id =");
    }
  });
});

describe("Retail history drill-down state", () => {
  const dialect = new PgDialect();
  const zone = "Asia/Beirut";
  it.each([
    ["equals", "="],
    ["gte", ">="],
    ["lte", "<="],
    ["gt", ">"],
    ["lt", "<"],
    ["between", "BETWEEN"],
  ] as const)("keeps numeric %s constraints in sales and catalog views", (operator, op) => {
    const condition = { operator, value: "12", ...(operator === "between" ? { end: "23" } : {}) };
    const { bind, values } = bindings();
    expect(retailCatalogHeaderPredicate({ filters: {}, conditions: { units: condition } }, query, bind)).toContain(
      " " + op + " "
    );
    const where = historyHeaderPredicate({ filters: {}, conditions: { receipt: condition } }, zone);
    if (!where) throw new Error("Missing receipt condition");
    const result = dialect.sqlToQuery(where);
    expect(result.sql).toContain(" " + op + " ");
    expect(result.params).toEqual(operator === "between" ? [12, 23] : [12]);
    expect(values).toEqual(result.params);
  });
  it.each(["contains", "equals"] as const)("restores %s text conditions as bound values", (operator) => {
    const condition = { operator, value: "QA%_1" };
    const { bind, values } = bindings();
    const marker = operator === "contains" ? "POSITION(" : "LOWER(";
    expect(retailCatalogHeaderPredicate({ filters: {}, conditions: { product: condition } }, query, bind)).toContain(
      marker
    );
    expect(values).toEqual(["qa%_1"]);
    const clause = historyHeaderPredicate({ filters: {}, conditions: { customer: condition } }, zone);
    if (!clause) throw new Error("Missing customer condition");
    expect(dialect.sqlToQuery(clause).params).toEqual(values);
    expect(
      historyHeaderPredicate({ filters: {}, conditions: { customer: condition } }, zone, "customer")
    ).toBeUndefined();
  });
  it("keeps numeric receipt selections distinct from blank statuses", () => {
    const predicate = historyHeaderPredicate(
      { filters: { receipt: { mode: "include", values: ["17"] }, status: { mode: "exclude", values: [null] } } },
      zone
    );
    if (!predicate) throw new Error("Missing filters");
    const result = dialect.sqlToQuery(predicate);
    expect(result.params).toEqual([17]);
    expect(result.sql).toMatch(/NOT .*IS NULL/i);
  });
  it("orders by local day or normalized customer with a unique fallback", () => {
    const order = (field: "customer" | "date", direction: "asc" | "desc") =>
      dialect.sqlToQuery(sql.join(historyHeaderOrder({ filters: {}, sort: { field, direction } }, zone), sql`, `));
    expect(order("customer", "asc").sql).toMatch(/^LOWER.* asc, .*"id" desc$/);
    expect(order("date", "desc").params).toEqual([zone]);
    expect(historyHeaderOrder({ filters: {} }, zone)).toHaveLength(2);
    expect(validHistoryTimeZone(zone)).toBe(zone);
    expect(validHistoryTimeZone(undefined)).toBe("UTC");
    for (const invalid of [42, "Bad/Zone", "A".repeat(65), "a b"]) expect(validHistoryTimeZone(invalid)).toBeNull();
  });
});
