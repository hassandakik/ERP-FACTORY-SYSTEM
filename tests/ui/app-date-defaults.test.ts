/**
 * Default dates follow the company's calendar day. At 00:30 in Beirut the UTC
 * date is still the day before, which these defaults used to show.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setAppTimezone } from "@/lib/queryClientGetAppDate";
import { todayStr as dailyReportToday } from "@/pages/factory/dailyproductionreport/utils";
import { todayStr as comparisonToday } from "@/pages/factory/productioncomparison/utils";
import { defaultStart } from "@/pages/fiscal-close-review/FiscalCloseReviewTypes";
import { todayIso } from "@/pages/sp/golden-coast/shared";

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
    ["daily production report", dailyReportToday],
    ["production comparison", comparisonToday],
    ["Golden Coast forms", todayIso],
  ])("%s uses the company's day, not the UTC day", (_name, today) => {
    expect(today()).toBe("2027-01-01");
  });

  it("starts the fiscal review in the company's year", () => {
    expect(defaultStart()).toBe("2027-01-01");
  });
});
