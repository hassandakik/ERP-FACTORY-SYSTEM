import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { headerActionList, phoneActionRuns } from "./pageHeaderActionList";

const period = (
  <ReportPeriodFilter
    value={{ preset: "today", fromDate: "2026-12-31", toDate: "2026-12-31" }}
    onChange={vi.fn()}
    data-testid="period"
  />
);

const visibleTypes = (actions: Parameters<typeof headerActionList>[0]) =>
  phoneActionRuns(headerActionList(actions), 2)
    .filter((run) => !run.hidden)
    .flatMap((run) =>
      run.actions.map((action) => (typeof action === "object" && "type" in action ? action.type : null))
    );

describe("phoneActionRuns", () => {
  it("keeps a report's period in view instead of its export", () => {
    expect(
      visibleTypes(
        <>
          <Button variant="outline">All months</Button>
          {period}
          <Button variant="outline">Export</Button>
        </>
      )
    ).toEqual([ReportPeriodFilter]);
  });

  it("prefers the page's filled button to its period", () => {
    expect(
      visibleTypes(
        <>
          {period}
          <Button variant="outline">Export</Button>
          <Button>Add</Button>
        </>
      )
    ).toEqual([Button]);
  });
});
