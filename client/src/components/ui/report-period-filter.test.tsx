import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { ReportPeriodFilter } from "./report-period-filter";
import { announceCompanyWorkspaceTransition } from "@/lib/companyWorkspaceEvents";
import type { PeriodFilterValue } from "@/lib/period-filter-types";

vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ formatDisplayDate: (date: Date) => date.toLocaleDateString("en-GB") }),
}));
vi.mock("@/i18n/catalog/erp-interface-labels", () => ({ uiLabel: (key: string) => key }));
afterEach(cleanup);

const month: PeriodFilterValue = { fromDate: "2024-01-01", toDate: "2024-01-31", preset: "last_1_month" };
function Filter({
  initial = month,
  normalize = false,
  jumpMode,
  maxDate,
  scopeKey,
  onNavigate,
}: {
  initial?: PeriodFilterValue;
  normalize?: boolean;
  jumpMode?: "day" | "range";
  maxDate?: Date;
  scopeKey?: string;
  onNavigate?: (value: PeriodFilterValue) => void;
}) {
  const [value, setValue] = useState<PeriodFilterValue>(normalize ? { ...initial, preset: "custom" } : initial);
  const change = (next: PeriodFilterValue) => setValue(normalize ? { ...next, preset: "custom" } : next);
  return (
    <>
      <ReportPeriodFilter
        scopeKey={scopeKey}
        value={value}
        onChange={change}
        onNavigate={
          onNavigate
            ? (next) => {
                onNavigate(next);
                change(next);
              }
            : undefined
        }
        jumpMode={jumpMode}
        maxDate={maxDate}
      />
      <output>
        {value.fromDate}|{value.toDate}|{value.preset}
      </output>
      <button onClick={() => change(month)}>External reset</button>
    </>
  );
}

describe("calendar report period navigation", () => {
  it("retains monthly cadence and whole-month limits through repeated custom steps", () => {
    render(<Filter />);
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByText("2024-02-01|2024-02-29|custom")).toBeTruthy();
    fireEvent.keyDown(window, { key: "+" });
    expect(screen.getByText("2024-03-01|2024-03-31|custom")).toBeTruthy();
    fireEvent.keyDown(window, { key: "-" });
    expect(screen.getByText("2024-02-01|2024-02-29|custom")).toBeTruthy();
  });
  it.each([
    [{ fromDate: "2024-12-23", toDate: "2024-12-25", preset: "this_week" }, "week", "2024-12-30|2025-01-01|custom"],
    [{ fromDate: "2024-01-01", toDate: "2024-12-31", preset: "this_year" }, "year", "2025-01-01|2025-12-31|custom"],
    [{ fromDate: "", toDate: "2024-02-29", preset: "custom" }, "day", "|2024-03-01|custom"],
  ] as const)("moves the appropriate unit and preserves open ranges", (initial, unit, expected) => {
    render(<Filter initial={initial} />);
    fireEvent.click(screen.getByRole("button", { name: "Next " + unit }));
    expect(screen.getByText(expected)).toBeTruthy();
  });
  it("handles a parent storing only date endpoints, and manual day selection resets cadence", () => {
    render(<Filter normalize />);
    fireEvent.keyDown(screen.getByTestId("period-filter-dropdown"), { key: "Enter" });
    fireEvent.click(screen.getByTestId("period-preset-this-month"));
    expect(screen.getByRole("button", { name: "Next month" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByRole("button", { name: "Previous month" })).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("period-filter-dropdown"), { key: "Enter" });
    fireEvent.click(screen.getByTestId("period-preset-today"));
    expect(screen.getByRole("button", { name: "Previous day" })).toBeTruthy();
  });
  it("preserves the range span on F2 and honors maxDate", () => {
    render(
      <Filter
        initial={{ fromDate: "2024-02-01", toDate: "2024-02-03", preset: "custom" }}
        maxDate={new Date(2024, 1, 5)}
      />
    );
    fireEvent.keyDown(window, { key: "F2" });
    fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "04/02/2024" } });
    expect((screen.getByTestId("button-date-jump-go") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "03/02/2024" } });
    fireEvent.click(screen.getByTestId("button-date-jump-go"));
    expect(screen.getByText("2024-02-03|2024-02-05|custom")).toBeTruthy();
  });
  it("preserves existing single-day F2 and URL synchronization callback, resetting cadence", () => {
    const onNavigate = vi.fn();
    render(<Filter jumpMode="day" onNavigate={onNavigate} />);
    fireEvent.keyDown(window, { key: "F2" });
    fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "15/02/2024" } });
    fireEvent.click(screen.getByTestId("button-date-jump-go"));
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith({
      fromDate: "2024-02-15",
      toDate: "2024-02-15",
      preset: "custom",
    });
    expect(screen.getByRole("button", { name: "Next day" })).toBeTruthy();
  });
  it("discards an open F2 prompt on company or statement scope changes", () => {
    const { rerender } = render(<Filter scopeKey="account:1" />);
    fireEvent.keyDown(window, { key: "F2" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    act(announceCompanyWorkspaceTransition);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "F2" });
    rerender(<Filter scopeKey="account:2" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("2024-01-01|2024-01-31|last_1_month")).toBeTruthy();
  });
  it("keeps All Time unchanged until the user chooses a date", () => {
    render(<Filter initial={{ fromDate: "", toDate: "", preset: "all_time" }} />);
    fireEvent.keyDown(window, { key: "+" });
    expect(screen.getByText("||all_time")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next day" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

it("does not change the secondary filter unless its own controls are targeted", () => {
  const primary = vi.fn();
  const secondary = vi.fn();
  render(
    <>
      <ReportPeriodFilter value={month} onChange={primary} data-testid="primary-period" />
      <ReportPeriodFilter value={month} onChange={secondary} primary={false} data-testid="secondary-period" />
    </>
  );
  fireEvent.keyDown(window, { key: "-" });
  expect(primary).toHaveBeenCalledTimes(1);
  expect(secondary).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByTestId("secondary-period"), { key: "+" });
  expect(secondary).toHaveBeenCalledExactlyOnceWith({ fromDate: "2024-02-01", toDate: "2024-02-29", preset: "custom" });
});

it("disables added navigation during an edit without changing the existing picker", () => {
  const change = vi.fn();
  render(<ReportPeriodFilter value={month} onChange={change} active={false} />);
  expect((screen.getByRole("button", { name: "Previous month" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.keyDown(window, { key: "-" });
  fireEvent.keyDown(window, { key: "F2" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(change).not.toHaveBeenCalled();
  expect((screen.getByTestId("period-filter-dropdown") as HTMLButtonElement).disabled).toBe(false);
});
