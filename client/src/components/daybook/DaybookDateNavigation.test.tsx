import { cleanup, fireEvent, render as renderBare, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useState, type ReactElement } from "react";
import { TestDateFormatProvider } from "../../../../tests/ui/testDateFormatProvider";
import { emulateViewport } from "../../../../tests/ui/viewport";
import { DaybookFilterBar } from "./DaybookFilterBar";
import type { PeriodFilterValue } from "@/lib/period-filter-types";

afterEach(cleanup);
const render = (ui: ReactElement) => renderBare(ui, { wrapper: TestDateFormatProvider });

function Harness({ scopeKey }: { scopeKey: string }) {
  const [period, setPeriod] = useState<PeriodFilterValue>({
    fromDate: "2026-12-22",
    toDate: "2026-12-22",
    preset: "today",
  });
  const [search, setSearch] = useState("");
  return (
    <>
      <DaybookFilterBar
        scopeKey={scopeKey}
        period={period}
        onPeriodChange={setPeriod}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search transactions"
        activeCount={0}
        hasActiveFilters={false}
      />
      <output>
        {period.fromDate}|{period.toDate}|{search}
      </output>
    </>
  );
}

describe("shared Daybook navigation across modes", () => {
  it.each(["erp", "properties", "factory", "pos"])("steps %s Daybook exactly once and retains search", (mode) => {
    render(<Harness scopeKey={mode + ":1"} />);
    fireEvent.change(screen.getByTestId("input-search"), { target: { value: "rent" } });
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect(screen.getByText("2026-12-21|2026-12-21|rent")).toBeTruthy();
    fireEvent.keyDown(window, { key: "+" });
    expect(screen.getByText("2026-12-22|2026-12-22|rent")).toBeTruthy();
  });

  it("shows one pair of buttons in phone mode and cancels F2 on company switch", () => {
    emulateViewport(390);
    const { rerender } = render(<Harness scopeKey="erp:1" />);
    expect(screen.getAllByRole("button", { name: "Previous day" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(screen.getByText("2026-12-23|2026-12-23|")).toBeTruthy();
    fireEvent.keyDown(window, { key: "F2" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    rerender(<Harness scopeKey="erp:2" />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
