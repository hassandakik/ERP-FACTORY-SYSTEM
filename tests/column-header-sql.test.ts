/**
 * Unit contract for the shared server-side column header SQL builder: every
 * user value is bound (never interpolated), blanks and exclusions are explicit,
 * unknown operators match nothing, and facet requests are validated.
 */
import { describe, expect, it } from "vitest";
import {
  columnFacetSql,
  columnHeaderOrder,
  columnHeaderWhere,
  escapeLikeLiteral,
  facetPage,
  FACET_PAGE_SIZE,
  parseFacetRequest,
  type HeaderSqlColumns,
} from "../server/lib/columnHeaderSql";

type Field = "name" | "qty" | "day";
const columns: HeaderSqlColumns<Field> = {
  fields: ["name", "qty", "day"],
  kinds: { name: "text", qty: "number", day: "date" },
  expressions: { name: "t.name", qty: "t.qty::text", day: "t.day::text" },
};

function binder() {
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  return { values, bind };
}

type Headers = Parameters<typeof columnHeaderWhere<Field>>[1];
const where = (headers: Headers, ignore?: Field) => {
  const { values, bind } = binder();
  return { text: columnHeaderWhere(columns, headers, bind, ignore), values };
};

describe("columnHeaderWhere", () => {
  it("is TRUE without rules and skips the ignored field", () => {
    expect(where({ filters: {} }).text).toBe("TRUE");
    expect(where({ filters: { name: { mode: "include", values: ["A"] } } }, "name").text).toBe("TRUE");
  });

  it("binds included values and matches blanks explicitly", () => {
    const { text, values } = where({ filters: { name: { mode: "include", values: ["A", null] } } });
    expect(text).toBe("(t.name = ANY($1::text[]) OR NULLIF(t.name, '') IS NULL)");
    expect(values).toEqual([["A"]]);
  });

  it("excludes values, including only-blank and empty selections", () => {
    expect(where({ filters: { name: { mode: "exclude", values: [null] } } }).text).toBe(
      "NOT COALESCE((NULLIF(t.name, '') IS NULL), FALSE)"
    );
    expect(where({ filters: { name: { mode: "include", values: [] } } }).text).toBe("FALSE");
  });

  it("escapes LIKE wildcards in contains and lowercases equals for text", () => {
    const contains = where({ filters: {}, conditions: { name: { operator: "contains", value: "50%_A" } } });
    expect(contains.text).toBe("LOWER(COALESCE(t.name, '')) LIKE ('%' || $1 || '%') ESCAPE '\\'");
    expect(contains.values).toEqual(["50\\%\\_a"]);
    const equals = where({ filters: {}, conditions: { name: { operator: "equals", value: "AbC" } } });
    expect(equals.text).toBe("LOWER(COALESCE(t.name, '')) = $1");
    expect(equals.values).toEqual(["abc"]);
  });

  it("matches nothing for operators a kind does not support", () => {
    expect(where({ filters: {}, conditions: { name: { operator: "gt", value: "a" } } }).text).toBe("FALSE");
    expect(where({ filters: {}, conditions: { qty: { operator: "nope" as never, value: "1" } } }).text).toBe("FALSE");
  });

  it("casts number and date comparisons and ranges", () => {
    const qty = where({ filters: {}, conditions: { qty: { operator: "gte", value: "5" } } });
    expect(qty.text).toBe("NULLIF(t.qty::text, '')::numeric >= $1::numeric");
    const day = where({
      filters: {},
      conditions: { day: { operator: "between", value: "2026-01-01", end: "2026-01-31" } },
    });
    expect(day.text).toBe("NULLIF(t.day::text, '')::date BETWEEN $1::date AND $2::date");
    expect(day.values).toEqual(["2026-01-01", "2026-01-31"]);
  });

  it("ANDs a value selection and a condition on different fields", () => {
    const { text } = where({
      filters: { name: { mode: "include", values: ["A"] } },
      conditions: { qty: { operator: "lt", value: "3" } },
    });
    expect(text).toBe("(t.name = ANY($1::text[])) AND NULLIF(t.qty::text, '')::numeric < $2::numeric");
  });
});

describe("header order and facets", () => {
  it("orders by the typed field with blanks last, or adds nothing", () => {
    expect(columnHeaderOrder(columns, undefined)).toBe("");
    expect(columnHeaderOrder(columns, { filters: {}, sort: { field: "qty", direction: "asc" } })).toBe(
      "NULLIF(t.qty::text, '')::numeric ASC NULLS LAST, "
    );
    expect(columnHeaderOrder(columns, { filters: {}, sort: { field: "name", direction: "desc" } })).toBe(
      "t.name DESC NULLS LAST, "
    );
  });

  it("binds the facet search and offset", () => {
    const { values, bind } = binder();
    const text = columnFacetSql(columns, { field: "name", search: "A_b", offset: 75, source: "rows" }, bind);
    expect(text).toContain("FROM rows WHERE LOWER(COALESCE(NULLIF(t.name, ''), '(blanks)')) LIKE $1");
    expect(values).toEqual(["%a\\_b%", 75]);
    const plain = binder();
    expect(columnFacetSql(columns, { field: "name", search: "", offset: 0, source: "rows" }, plain.bind)).toContain(
      "FROM rows WHERE TRUE"
    );
  });

  it("pages facet values and reports the next offset only when more exist", () => {
    const many = Array.from({ length: FACET_PAGE_SIZE + 1 }, (_, index) => `v${index}`);
    expect(facetPage([{ values: many }], 0)).toEqual({ values: many.slice(0, FACET_PAGE_SIZE), nextOffset: 75 });
    expect(facetPage([{ values: ["a", null] }], 75)).toEqual({ values: ["a", null], nextOffset: null });
    expect(facetPage([], 0)).toEqual({ values: [], nextOffset: null });
    expect(facetPage([{ values: "bad" }], 0)).toEqual({ values: [], nextOffset: null });
  });

  it("validates the facet request trio", () => {
    const isField = (value: unknown): value is Field => value === "name" || value === "qty" || value === "day";
    expect(parseFacetRequest({}, isField)).toBeNull();
    expect(parseFacetRequest({ headerField: "name", headerSearch: "x", headerOffset: "75" }, isField)).toEqual({
      field: "name",
      search: "x",
      offset: 75,
    });
    const invalid: Record<string, unknown>[] = [
      { headerField: "secret", headerSearch: "", headerOffset: "0" },
      { headerField: "name", headerSearch: 1, headerOffset: "0" },
      { headerField: "name", headerSearch: "x".repeat(501), headerOffset: "0" },
      { headerField: "name", headerSearch: "", headerOffset: 0 },
      { headerField: "name", headerSearch: "", headerOffset: "-1" },
    ];
    for (const query of invalid) expect(parseFacetRequest(query, isField)).toBe("invalid");
  });

  it("escapes backslash, percent and underscore for LIKE", () => {
    expect(escapeLikeLiteral("a\\b%c_d")).toBe("a\\\\b\\%c\\_d");
  });
});
