import { describe, expect, it } from "vitest";

import { parseListPagination, wantsListPagination } from "../server/lib/listPagination";
import { parseId } from "../server/lib/parseId";

const SIZES = { defaultPageSize: 100, maxPageSize: 250 };

describe("parseListPagination", () => {
  it("reads page and limit, and caps the limit", () => {
    expect(parseListPagination({ page: "3", limit: "20" }, SIZES)).toMatchObject({ page: 3, limit: 20, offset: 40 });
    expect(parseListPagination({ limit: "9999" }, SIZES)).toMatchObject({ page: 1, limit: 250, offset: 0 });
    expect(parseListPagination({}, SIZES)).toMatchObject({ requested: false, page: 1, limit: 100, offset: 0 });
  });

  it("falls back on bad values and prefers limit over pageSize", () => {
    expect(parseListPagination({ page: "-2", limit: "abc" }, SIZES)).toMatchObject({ page: 1, limit: 100 });
    expect(parseListPagination({ limit: "10", pageSize: "50" }, SIZES)).toMatchObject({ limit: 10, pageSize: 10 });
    expect(parseListPagination({ pageSize: "50" }, SIZES)).toMatchObject({ limit: 50, pageSize: 50 });
  });

  it("lets an explicit offset decide the page", () => {
    expect(parseListPagination({ offset: "45", limit: "20", page: "9" }, SIZES)).toMatchObject({ page: 3, offset: 45 });
    expect(parseListPagination({ offset: "-5" }, SIZES)).toMatchObject({ page: 1, offset: 0 });
  });

  it("knows a paged request from a whole-list request", () => {
    for (const key of ["page", "limit", "pageSize", "offset"]) expect(wantsListPagination({ [key]: "1" })).toBe(true);
    expect(wantsListPagination({ pagination: "1" })).toBe(true);
    expect(wantsListPagination({ pagination: "0", search: "x" })).toBe(false);
  });
});

describe("parseId", () => {
  it("accepts positive whole numbers only", () => {
    expect(parseId("42")).toBe(42);
    expect(parseId(42)).toBe(42);
    for (const bad of ["", "0", "-1", "1.5", "abc", null, undefined, true, ["5"], {}, NaN])
      expect(parseId(bad)).toBeNull();
  });

  it("refuses ids too large to be exact", () => {
    expect(parseId("9007199254740993")).toBeNull();
    expect(parseId(1e20)).toBeNull();
  });
});
