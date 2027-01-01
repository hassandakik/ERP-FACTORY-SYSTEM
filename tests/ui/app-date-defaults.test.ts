/**
 * Default dates follow the company's calendar day. At 00:30 in Beirut the UTC
 * date is still the day before, which these defaults used to show.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setAppTimezone } from "@/lib/queryClientGetAppDate";
import * as daily from "@/pages/factory/dailyproductionreport/utils";
import * as comparison from "@/pages/factory/productioncomparison/utils";
import { defaultStart } from "@/pages/fiscal-close-review/FiscalCloseReviewTypes";

describe("default dates just after local midnight", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T22:30:00Z"));
    setAppTimezone("Asia/Beirut");
  });

  afterEach(() => {
    setAppTimezone(null);
    vi.useRealTimers();
  });

  it.each([
    ["daily production report", daily.todayStr],
    ["production comparison", comparison.todayStr],
  ])("%s uses the company's day, not the UTC day", (_name, today) => {
    expect(today()).toBe("2027-01-01");
  });

  it("ends a month on its last day", () => {
    vi.setSystemTime(new Date("2026-07-15T09:00:00Z"));
    expect([daily.monthStart(), daily.monthEnd()]).toEqual(["2026-07-01", "2026-07-31"]);
    expect(daily.lastMonthRange()).toEqual(["2026-06-01", "2026-06-30"]);
    expect([daily.weekStart(), daily.weekEnd()]).toEqual(["2026-07-13", "2026-07-19"]);
    expect(comparison.thisMonthRange()).toEqual(["2026-07-01", "2026-07-31"]);
    expect(comparison.lastMonthRange()).toEqual(["2026-06-01", "2026-06-30"]);
  });

  it("counts yesterday and this year from the company's day", () => {
    expect([daily.yesterdayStr(), comparison.yesterdayStr()]).toEqual(["2026-12-31", "2026-12-31"]);
    expect(comparison.thisYearRange()).toEqual(["2027-01-01", "2027-12-31"]);
  });

  it("starts the fiscal review in the company's year", () => {
    expect(defaultStart()).toBe("2027-01-01");
  });
});
