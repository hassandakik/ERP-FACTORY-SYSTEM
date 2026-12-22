import { format, subDays } from "date-fns";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { NavigablePeriodFilter } from "./navigable-period-filter";
import { SingleDateNavigation } from "./single-date-navigation";
import type { PeriodFilterValue } from "@/lib/period-filter-types";

vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ formatDisplayDate: (date: Date) => date.toLocaleDateString("en-GB") }),
}));

vi.mock("@/i18n/catalog/erp-interface-labels", () => ({ uiLabel: (key: string) => key }));

afterEach(cleanup);
const range: PeriodFilterValue = { fromDate: "2026-12-20", toDate: "2026-12-22", preset: "custom" };
function ReportFilter({
  initial = range,
  scopeKey = "company:1",
  maxDate,
}: {
  initial?: PeriodFilterValue;
  scopeKey?: string;
  maxDate?: Date;
}) {
  const [period, setPeriod] = useState(initial);
  return (
    <>
      <NavigablePeriodFilter scopeKey={scopeKey} value={period} onChange={setPeriod} maxDate={maxDate} />
      <output>
        {period.fromDate}|{period.toDate}|{period.preset}
      </output>
      <input aria-label="Search or notes" />
    </>
  );
}

describe("migrated daily report filters", () => {
  it("uses the same step for buttons and keys without changing the range length", () => {
    render(<ReportFilter />);
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect(screen.getByText("2026-12-19|2026-12-21|custom")).toBeTruthy();
    fireEvent.keyDown(window, { key: "+", code: "NumpadAdd" });
    expect(screen.getByText("2026-12-20|2026-12-22|custom")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Search or notes" }), { key: "-" });
    expect(screen.getByText("2026-12-20|2026-12-22|custom")).toBeTruthy();
  });

  it("keeps the existing F2 single-day jump and max-date restriction", () => {
    render(<ReportFilter maxDate={new Date(2026, 11, 22)} />);
    expect((screen.getByRole("button", { name: "Next day" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window, { key: "F2" });
    fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "12/23/2026" } });
    expect((screen.getByTestId("button-date-jump-go") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "12/18/2026" } });
    fireEvent.click(screen.getByTestId("button-date-jump-go"));
    expect(screen.getByText("2026-12-18|2026-12-18|custom")).toBeTruthy();
  });

  it("steps from All Time and permits F2 selection of a day", () => {
    render(<ReportFilter initial={{ fromDate: "", toDate: "", preset: "all_time" }} />);
    expect((screen.getByRole("button", { name: "Previous day" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.keyDown(window, { key: "-" });
    const day = format(subDays(new Date(), 1), "yyyy-MM-dd");
    expect(screen.getByText(day + "|" + day + "|custom")).toBeTruthy();
    fireEvent.keyDown(window, { key: "F2" });
    fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "12/22/2026" } });
    fireEvent.click(screen.getByTestId("button-date-jump-go"));
    expect(screen.getByText("2026-12-22|2026-12-22|custom")).toBeTruthy();
  });
});

function BalesFilterPair() {
  const [date, setDate] = useState("2026-12-22");
  return (
    <>
      <input aria-label="Summary date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <SingleDateNavigation
        date={date}
        onChange={setDate}
        scopeKey="table"
        previousTestId="table-prev"
        nextTestId="table-next"
      >
        <input aria-label="Table date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </SingleDateNavigation>
    </>
  );
}
it("steps the linked Bales History filters exactly once and updates both selectors", () => {
  render(<BalesFilterPair />);
  const summary = screen.getByLabelText("Summary date") as HTMLInputElement;
  const table = screen.getByLabelText("Table date") as HTMLInputElement;
  fireEvent.keyDown(window, { key: "-" });
  expect(summary.value).toBe("2026-12-21");
  expect(table.value).toBe("2026-12-21");
  fireEvent.click(screen.getByTestId("table-next"));
  expect(summary.value).toBe("2026-12-22");
  expect(table.value).toBe("2026-12-22");
  fireEvent.change(table, { target: { value: "" } });
  fireEvent.keyDown(window, { key: "-" });
  expect(summary.value).toBe(format(subDays(new Date(), 1), "yyyy-MM-dd"));
  expect(table.value).toBe(summary.value);
});
