import { describe, expect, it } from "vitest";
import { jumpDateRange, stepDateRange, type DateNavigationUnit } from "./date-navigation";
import type { PeriodFilterValue } from "@/lib/period-filter-types";

const range = (fromDate: string, toDate = fromDate): PeriodFilterValue => ({ fromDate, toDate, preset: "custom" });

describe("date-only report navigation", () => {
  it.each([
    ["2026-12-31", "2027-01-01", "day"],
    ["2024-02-28", "2024-02-29", "day"],
    ["2026-03-31", "2026-04-30", "month"],
    ["2024-02-29", "2025-02-28", "year"],
    ["2026-03-25", "2026-04-01", "week"],
  ] as const)("steps %s to %s by %s", (from, to, unit) => {
    expect(stepDateRange(range(from), 1, unit)).toEqual(range(to));
  });

  it("preserves the length of custom and weekly ranges", () => {
    expect(stepDateRange(range("2026-12-29", "2027-01-03"), -1, "day")).toEqual(range("2026-12-28", "2027-01-02"));
    expect(stepDateRange(range("2026-03-23", "2026-03-29"), 1, "week")).toEqual(range("2026-03-30", "2026-04-05"));
  });

  it("preserves calendar month and year boundaries in each direction", () => {
    const feb = range("2024-02-01", "2024-02-29");
    expect(stepDateRange(feb, -1, "month")).toEqual(range("2024-01-01", "2024-01-31"));
    expect(stepDateRange(feb, 1, "month")).toEqual(range("2024-03-01", "2024-03-31"));
    expect(stepDateRange(range("2026-01-01", "2026-12-31"), 1, "year")).toEqual(range("2027-01-01", "2027-12-31"));
  });

  it("preserves open ranges and rejects them where both dates are required", () => {
    expect(stepDateRange(range("", "2026-01-01"), -1, "day")).toEqual(range("", "2025-12-31"));
    expect(stepDateRange(range("2026-01-01", ""), 1, "day")).toEqual(range("2026-01-02", ""));
    expect(stepDateRange(range("", "2026-01-01"), 1, "day", { requireBoundedRange: true })).toBeUndefined();
  });

  it.each(["", "2026-02-30", "2026-13-01", "broken", "2026-2-01"])("does not step malformed date %s", (date) => {
    expect(stepDateRange(range(date), 1, "day")).toBeUndefined();
  });

  it("rejects reversed and out-of-bounds results atomically", () => {
    expect(stepDateRange(range("2026-02-02", "2026-02-01"), 1, "day")).toBeUndefined();
    expect(stepDateRange(range("2026-01-01", "2026-01-02"), 1, "day", { maxDate: "2026-01-02" })).toBeUndefined();
    expect(stepDateRange(range("2026-01-01"), -1, "day", { minDate: "2026-01-01" })).toBeUndefined();
    expect(stepDateRange(range("9999-12-31"), 1, "day")).toBeUndefined();
    expect(stepDateRange(range("0001-01-01"), -1, "day")).toBeUndefined();
  });

  it.each(["day", "week", "month", "year"] as DateNavigationUnit[])("leaves All Time unchanged for %s", (unit) => {
    expect(stepDateRange({ fromDate: "", toDate: "", preset: "all_time" }, 1, unit)).toBeUndefined();
  });

  it("jumps to an exact anchor date and keeps the range length", () => {
    expect(jumpDateRange(range("2026-12-01", "2026-12-07"), "2027-01-01")).toEqual(range("2027-01-01", "2027-01-07"));
    expect(jumpDateRange(range("", "2026-12-07"), "2027-01-01")).toEqual(range("", "2027-01-01"));
    expect(jumpDateRange({ fromDate: "", toDate: "", preset: "all_time" }, "2027-01-01")).toEqual(range("2027-01-01"));
    expect(jumpDateRange(range("2026-12-01", "2026-12-07"), "2027-01-01", { maxDate: "2027-01-05" })).toBeUndefined();
    expect(jumpDateRange(range("2026-12-01"), "2027-02-29")).toBeUndefined();
  });
});
