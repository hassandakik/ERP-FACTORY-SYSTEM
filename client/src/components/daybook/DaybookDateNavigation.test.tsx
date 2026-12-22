import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { DaybookFilterBar } from "./DaybookFilterBar";
import type { PeriodFilterValue } from "@/lib/period-filter-types";

vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ formatDisplayDate: (date: Date) => date.toLocaleDateString("en-GB") }),
}));
vi.mock("@/i18n/catalog/erp-interface-labels", () => ({ uiLabel: (key: string) => key }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (key: string) => key }),
}));

const phone = vi.hoisted(() => ({ value: false }));
vi.mock("@/hooks/use-erp-phone-layout", () => ({ useErpPhoneLayout: () => phone.value }));
afterEach(() => {
  cleanup();
  phone.value = false;
});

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
    phone.value = true;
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
