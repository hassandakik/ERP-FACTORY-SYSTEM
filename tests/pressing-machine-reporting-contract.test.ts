/**
 * Pressing history filter and saved-view input contracts. The report itself
 * (Beirut date/minute filters, KG, search, frozen paging, condensed groups,
 * company and operator scope) is exercised over HTTP in
 * tests/pressing-machine-http.test.ts, and the page in
 * tests/ui/pressing-history-report-behavior.test.tsx.
 */
import { describe, expect, it } from "vitest";
import {
  PRESSING_REPORT_COLUMNS,
  PRESSING_DEFAULT_COLUMNS,
  pressingReportFiltersSchema,
  pressingSavedViewSchema,
} from "../shared/pressingReportContracts";

describe("pressing machine Phase 6 reporting contracts", () => {
  it("rejects invalid dates, excessive pagination and unknown filter fields", () => {
    expect(pressingReportFiltersSchema.safeParse({ from: "2026-02-30" }).success).toBe(false);
    expect(pressingReportFiltersSchema.safeParse({ from: "2026-10-27" }).success).toBe(true);
    expect(
      pressingReportFiltersSchema.safeParse({
        from: "2026-10-28",
        fromTime: "08:05",
        to: "2026-10-28",
        toTime: "17:45",
      }).success
    ).toBe(true);
    expect(pressingReportFiltersSchema.safeParse({ fromTime: "24:00" }).success).toBe(false);
    expect(pressingReportFiltersSchema.safeParse({ toTime: "12:60" }).success).toBe(false);
    expect(pressingReportFiltersSchema.safeParse({ fromTime: "9:05" }).success).toBe(false);
    expect(pressingReportFiltersSchema.safeParse({ limit: "251" }).success).toBe(false);
    expect(pressingReportFiltersSchema.safeParse({ page: "0" }).success).toBe(false);
    expect(pressingReportFiltersSchema.safeParse({ companyId: 999 }).success).toBe(false);
    expect(pressingReportFiltersSchema.safeParse({ status: "invalid" }).success).toBe(false);
    expect(pressingReportFiltersSchema.safeParse({ weightKg: "40" }).success).toBe(true);
    expect(pressingReportFiltersSchema.safeParse({ weightKg: "45.5" }).success).toBe(true);
    expect(pressingReportFiltersSchema.safeParse({ weightKg: "0" }).success).toBe(false);
    expect(pressingReportFiltersSchema.safeParse({ weightKg: "-1" }).success).toBe(false);
  });
  it("accepts saved view filters and strict column names", () => {
    const view = {
      name: "My Daily Scan",
      mode: "detailed",
      isDefault: true,
      filters: { from: "2026-10-27", to: "2026-10-27", status: "active" },
      visibleColumns: [...PRESSING_DEFAULT_COLUMNS],
    };
    expect(pressingSavedViewSchema.safeParse(view).success).toBe(true);
    expect(
      pressingSavedViewSchema.safeParse({ ...view, filters: { ...view.filters, fromTime: "08:00", toTime: "10:30" } })
        .success
    ).toBe(true);
    expect(pressingSavedViewSchema.safeParse({ ...view, visibleColumns: ["random_sql_column"] }).success).toBe(false);
    expect(PRESSING_REPORT_COLUMNS).toContain("secondsSincePrevious");
    expect(PRESSING_REPORT_COLUMNS).toContain("bales");
  });
});
