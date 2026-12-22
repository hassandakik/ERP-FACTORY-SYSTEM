import { describe, it, expect } from "vitest";
import {
  stepBrowseValue,
  jumpBrowseValue,
  calendarMonthRange,
  stepMonthSet,
  jumpMonthSet,
} from "./browse-date-navigation";

describe("native browsing dates", () => {
  it("steps a day across month, leap day and year boundaries", () => {
    expect(stepBrowseValue("2024-03-01", -1, "day")).toBe("2024-02-29");
    expect(stepBrowseValue("2026-12-31", 1, "day")).toBe("2027-01-01");
  });
  it("preserves native month and year formats", () => {
    expect(stepBrowseValue("2026-12", 1, "month")).toBe("2027-01");
    expect(stepBrowseValue("2027", -1, "year")).toBe("2026");
    expect(jumpBrowseValue("2024-02-29", "month")).toBe("2024-02");
    expect(jumpBrowseValue("2024-02-29", "year")).toBe("2024");
  });
  it("does not step empty, invalid or out-of-bound values", () => {
    expect(stepBrowseValue("", 1, "day")).toBeUndefined();
    expect(stepBrowseValue("2024-02-30", 1, "day")).toBeUndefined();
    expect(stepBrowseValue("2026-13", -1, "month")).toBeUndefined();
    expect(stepBrowseValue("2026-12-22", 1, "day", undefined, "2026-12-22")).toBeUndefined();
    expect(stepBrowseValue("2000", -1, "year", "2000", "2100")).toBeUndefined();
    expect(jumpBrowseValue("2101-01-01", "year", "2000", "2100")).toBeUndefined();
  });
  it("gets full calendar month boundaries", () => {
    expect(calendarMonthRange("2024-02")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(calendarMonthRange("2025-02")).toEqual({ from: "2025-02-01", to: "2025-02-28" });
    expect(calendarMonthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(calendarMonthRange("9999-12")).toEqual({ from: "9999-12-01", to: "9999-12-31" });
    expect(calendarMonthRange("2026-13")).toBeUndefined();
  });
  it("moves a month selection together without filling holes", () => {
    expect(stepMonthSet(["2026-10", "2026-12"], 1)).toEqual(["2026-11", "2027-01"]);
    expect(jumpMonthSet(["2026-10", "2026-12"], "2024-02-29")).toEqual(["2024-02", "2024-04"]);
    expect(stepMonthSet([], 1)).toBeUndefined();
    expect(jumpMonthSet([], "2024-03-20")).toEqual(["2024-03"]);
    expect(stepMonthSet(["2026-12", "bad"], 1)).toBeUndefined();
    expect(jumpMonthSet(["2026-13"], "2024-01-01")).toBeUndefined();
    expect(jumpMonthSet(["9999-11", "9999-12"], "9999-12-01")).toBeUndefined();
  });
});
