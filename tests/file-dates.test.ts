import { describe, expect, it } from "vitest";

import { fileDates } from "../server/lib/fileDates";

describe("dates in files the server makes", () => {
  it.each([
    ["DD/MM/YYYY", "27/12/2026"],
    ["MM/DD/YYYY", "12/27/2026"],
    ["spelled", "27 Dec 2026"],
  ] as const)("writes a stored day and a moment as %s", (format, text) => {
    const dates = fileDates(format);
    expect(dates.day("2026-12-27")).toBe(text);
    expect(dates.day(new Date(2026, 11, 27, 9, 5))).toBe(text);
    expect(dates.dayTime(new Date(2026, 11, 27, 9, 5))).toBe(`${text} 09:05`);
  });

  it.each([null, undefined, "", "not a date"])("leaves %s empty", (value) => {
    expect(fileDates("DD/MM/YYYY").day(value)).toBe("");
    expect(fileDates("DD/MM/YYYY").dayTime(value)).toBe("");
  });
});
