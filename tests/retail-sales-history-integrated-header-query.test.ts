import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { retailSalesHistoryHeaderContract } from "@shared/retailSalesHistoryHeaderFilters";
import {
  historyHeaderOrder,
  historyHeaderPredicate,
  validHistoryTimeZone,
} from "../server/routes/pos/retailSalesHistoryHeaderQuery";
import { defined } from "@shared/defined";

const dialect = new PgDialect();
const parse = (input: unknown) => {
  const result = retailSalesHistoryHeaderContract.parse(JSON.stringify(input));
  if (!result) throw new Error("Invalid fixture contract");
  return result;
};

describe("integrated Retail Sales History column filters", () => {
  it.each([
    ["gt", ">"],
    ["lt", "<"],
  ] as const)("uses strict receipt comparison %s", (operator, symbol) => {
    const headers = parse({ filters: {}, conditions: { receipt: { operator, value: "123" } } });
    const predicate = dialect.sqlToQuery(
      defined(historyHeaderPredicate(headers, "UTC"), "historyHeaderPredicate(header...")
    );
    expect(predicate.sql).toMatch(new RegExp(" " + symbol + " \\$[0-9]+"));
    expect(predicate.params).toContain(123);
  });

  it("preserves blank inclusion and SQL-null-safe exclusion", () => {
    const include = parse({ filters: { status: { mode: "include", values: [null, "finalized"] } } });
    const exclude = parse({ filters: { status: { mode: "exclude", values: ["finalized"] } } });
    const a = dialect.sqlToQuery(defined(historyHeaderPredicate(include, "UTC"), "historyHeaderPredicate(includ..."));
    const b = dialect.sqlToQuery(defined(historyHeaderPredicate(exclude, "UTC"), "historyHeaderPredicate(exclud..."));
    expect(a.sql).toContain("IS NULL");
    expect(a.params).toContain("finalized");
    expect(b.sql).toContain("NOT COALESCE");
    expect(b.params).toContain("finalized");
  });

  it("uses stored sale customer labels and ignores the facet's own predicate", () => {
    const headers = parse({
      filters: {
        customer: { mode: "include", values: ["Walk-in"] },
        status: { mode: "exclude", values: ["cancelled"] },
      },
    });
    const full = dialect.sqlToQuery(
      defined(historyHeaderPredicate(headers, "UTC"), "historyHeaderPredicate(header...")
    );
    const facet = dialect.sqlToQuery(
      defined(historyHeaderPredicate(headers, "UTC", "customer"), "historyHeaderPredicate(header...")
    );
    expect(full.sql).toContain("customer_name");
    expect(facet.params).not.toContain("Walk-in");
    expect(facet.params).toContain("cancelled");
  });

  it("uses deterministic id tie-breaks and accepts valid report time zones", () => {
    const headers = parse({ filters: {}, sort: { field: "date", direction: "asc" } });
    const order = historyHeaderOrder(headers, "Asia/Beirut");
    expect(order).toHaveLength(2);
    expect(dialect.sqlToQuery(order[1]).sql).toMatch(/"id" desc/i);
    expect(validHistoryTimeZone("Asia/Beirut")).toBe("Asia/Beirut");
    expect(validHistoryTimeZone("Invalid/Zone")).toBeNull();
  });
});
