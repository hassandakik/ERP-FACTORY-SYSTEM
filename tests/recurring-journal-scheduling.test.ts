// Posting safety (row lock, rechecked next date, Factory daybook mirror) is
// exercised against the database in tests/erp-writers-engine.test.ts.
import { describe, expect, it } from "vitest";
import {
  deriveRecurringDescriptionTemplate,
  firstRecurringRunDate,
  nextMonthEndIso,
  renderRecurringDescription,
} from "../server/services/accounting/recurring-journal/recurringJournalService";

describe("recurring journal scheduling", () => {
  it("schedules a source-month voucher for the following month end", () => {
    expect(firstRecurringRunDate("2026-09-30", "UTC", new Date("2026-09-30T12:00:00Z"))).toBe("2026-10-31");
  });

  it("uses the current month end when the source voucher is from an older month", () => {
    expect(firstRecurringRunDate("2026-08-31", "UTC", new Date("2026-09-15T12:00:00Z"))).toBe("2026-09-30");
  });

  it("handles year boundaries", () => {
    expect(nextMonthEndIso("2026-12-31")).toBe("2027-01-31");
  });

  it("templates both the source month and year", () => {
    const template = deriveRecurringDescriptionTemplate("Savings Kinshasa September 2026", "2026-09-30");
    expect(template).toBe("Savings Kinshasa {{month}} {{year}}");
    expect(renderRecurringDescription(template, "2027-01-31")).toBe("Savings Kinshasa January 2027");
  });
});
