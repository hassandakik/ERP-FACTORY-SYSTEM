import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql, type SQL } from "drizzle-orm";
import { stockQueryDirectoryContract as directory } from "@shared/stockQueryDirectoryHeaders";
import { stockItemHeaderFields } from "@shared/stockItemHeaderFilters";
import {
  stockQueryDirectoryConditions,
  stockQueryDirectoryOrder,
} from "../server/services/inventory/stockQueryDirectoryQuery";
import { stockItemHeaderConditions, stockItemHeaderOrder } from "../server/services/inventory/stockItemHeaderQuery";
import { parseMonthlyBaleHeaderRequest } from "../server/services/factory/monthlyProductionBaleHeaders";
import { matchMhdItems } from "../server/services/reports/mhdItemMatching";

const compile = (parts: SQL[]) => new PgDialect().sqlToQuery(sql.join(parts, sql`, `));

describe("Stock Query after returning from item detail", () => {
  it.each(["asc", "desc"] as const)("round trips a %s code sort, literal search and blank selection", (direction) => {
    const state = {
      filters: { status: { mode: "exclude" as const, values: ["Inactive", null] } },
      conditions: {
        code: { operator: "contains" as const, value: "QA%_1" },
        name: { operator: "equals" as const, value: "Test" },
      },
      sort: { field: "code" as const, direction },
    };
    const restored = directory.parse(directory.encode(state));
    expect(restored).toEqual(state);
    if (!restored) throw new Error("Missing restored filters");
    const all = compile(stockQueryDirectoryConditions(restored));
    expect(all.params).toEqual(["Inactive", "QA%_1", "Test"]);
    expect(all.sql).toContain("NOT (");
    expect(all.sql).toContain("IS NULL");
    expect(all.sql).toContain("strpos(lower(");
    expect(all.sql).not.toContain("QA%_1");
    expect(compile(stockQueryDirectoryConditions(restored, "code")).params).toEqual(["Inactive", "Test"]);
    expect(compile(stockQueryDirectoryConditions(restored, "status")).params).toEqual(["QA%_1", "Test"]);
    const ordered = compile(stockQueryDirectoryOrder(restored)).sql;
    expect(ordered.split(direction + " nulls last")).toHaveLength(3);
    expect(ordered).toMatch(/"id" asc$/);
  });
  it("separates blank-only and empty selections and keeps a stable default page order", () => {
    const blank = compile(stockQueryDirectoryConditions({ filters: { name: { mode: "include", values: [null] } } }));
    expect(blank.sql).toContain("false OR");
    expect(blank.sql).toContain("IS NULL");
    expect(compile(stockQueryDirectoryConditions({ filters: { code: { mode: "include", values: [] } } })).sql).toBe(
      "false"
    );
    expect(compile(stockQueryDirectoryOrder({ filters: {} })).sql).toMatch(/"name" asc, .*"id" asc$/);
  });
  it.each(stockItemHeaderFields)("preserves the %s sort while refreshing only that column's options", (field) => {
    const headers = {
      filters: { [field]: { mode: "include" as const, values: ["Example", null] } },
      sort: { field, direction: "desc" as const },
    };
    expect(stockItemHeaderConditions(headers, field)).toEqual([]);
    const predicate = compile(stockItemHeaderConditions(headers));
    expect(predicate.params).toContain("Example");
    expect(predicate.sql).toContain(field === "aliases" ? "NOT EXISTS" : "IS NULL");
    expect(compile(stockItemHeaderOrder(headers)).sql).toMatch(/desc nulls last, .*"id" asc$/);
  });
  it("retains the alias company boundary, name search and item tie-breaker", () => {
    const filters = { aliases: { mode: "exclude" as const, values: ["AL-2"] } };
    const query = compile(
      stockItemHeaderConditions({ filters, conditions: { name: { operator: "contains", value: "QA" } } })
    );
    expect(query.sql).toContain("NOT (EXISTS");
    expect(query.sql).toMatch(/"company_id" = .*"company_id"/);
    expect(query.params).toEqual(["AL-2", "QA"]);
    expect(
      compile(
        stockItemHeaderConditions({
          filters: { aliases: { mode: "include", values: [null] } },
          conditions: { name: { operator: "equals", value: "Demo" } },
        })
      ).params
    ).toEqual(["Demo"]);
    expect(compile(stockItemHeaderOrder({ filters })).sql).toMatch(/"name" asc, .*"id" asc$/);
    expect(compile(stockItemHeaderOrder({ filters, sort: { field: "aliases", direction: "asc" } })).sql).toContain(
      "asc nulls last"
    );
  });
});

describe("Factory bale report header restoration", () => {
  it("keeps valid page offsets, trimmed searches, and the encoded sort", () => {
    const headerFilters = JSON.stringify({ filters: {}, sort: { field: "date", direction: "desc" } });
    expect(parseMonthlyBaleHeaderRequest({ headerFilters }, "condensed")?.encoded).toBe(headerFilters);
    expect(
      parseMonthlyBaleHeaderRequest({ headerField: "reference", headerSearch: " QA ", headerOffset: "75" }, "detailed")
        ?.facet
    ).toEqual({ field: "reference", search: "QA", offset: 75 });
    expect(parseMonthlyBaleHeaderRequest({ headerField: "date" }, "condensed")?.facet).toEqual({
      field: "date",
      search: "",
      offset: 0,
    });
  });
  it.each([
    { headerFilters: "{" },
    { headerOffset: "0" },
    { headerSearch: "x" },
    { headerField: "reference" },
    { headerField: "date", headerSearch: 42 },
    { headerField: "date", headerSearch: "x".repeat(201) },
    ...["-1", "1.2", "100001", "9007199254740992", 1].map((headerOffset) => ({ headerField: "date", headerOffset })),
  ])("rejects an invalid condensed view %j", (query) => {
    expect(parseMonthlyBaleHeaderRequest(query, "condensed")).toBeNull();
  });
});

it("does not substitute an ambiguous or indirectly linked stock item on return", () => {
  const row = (companyId: number, id: number, code: string, ...aliases: string[]) => ({ companyId, id, code, aliases });
  const rows = [
    row(1, 1, "001", " AB "),
    row(1, 2, "002"),
    row(2, 3, "ab", "third"),
    row(2, 4, "002"),
    row(2, 5, "002"),
    row(3, 6, "third"),
    row(4, 7, "001", "002"),
  ];
  expect(matchMhdItems(1, [1, 2, 3, 4], rows).items).toEqual({
    1: { 1: 1, 2: 3, 4: "conflict" },
    2: { 1: 2, 2: "conflict", 4: "conflict" },
  });
});
