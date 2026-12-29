/** The Sales Report's look: readable switched-on filters, the selected row, and the chart scale's currency. */
import type React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CurrencyContext } from "@/contexts/CurrencyContextValueProvider";
import { SalesReportTrend } from "@/pages/sales-report/SalesReportTrend";
import { PHONE_BAR_CLASS, PHONE_SHEET_CLASS, TABLE_CLASS, TOOLBAR_CLASS } from "@/pages/sales-report/salesReportStyles";
import type { DailySummary } from "@/pages/salesreportlegacy/types";

type CurrencyValue = React.ContextType<typeof CurrencyContext>;
const kwacha = { convertToDisplay: (value: number) => value * 25 } as CurrencyValue;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const group = (dateKey: string, totalSales: number) =>
  ({ dateKey, date: dateKey, displayDate: dateKey, totalSales, costProfit: totalSales / 4 }) as DailySummary;

describe("Sales Report look", () => {
  it("shows the chart scale in the display currency, like its tooltip and the totals", () => {
    // jsdom has no layout, so the chart needs a size to draw its scale.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 600, 240));
    render(
      <CurrencyContext.Provider value={kwacha}>
        <SalesReportTrend groups={[group("2026-11-27", 0), group("2026-11-28", 300)]} formatAmount={(v) => `K ${v}`} />
      </CurrencyContext.Provider>
    );
    const figure = screen.getByTestId("sales-trend");
    expect(figure).toHaveTextContent("7,500");
    expect(figure.textContent).not.toMatch(/(^|\D)300(\D|$)/);
  });

  it.each([
    ["desktop bar", TOOLBAR_CLASS],
    ["phone bar", PHONE_BAR_CLASS],
    ["phone sheet", PHONE_SHEET_CLASS],
  ])("keeps the filled colour of a switched-on filter in the %s", (_place, classes) => {
    const recoloured = classes.split(" ").filter((name) => name.includes(":bg-foreground/"));
    expect(recoloured.length).toBeGreaterThan(0);
    for (const name of recoloured) expect(name).toContain(":not(.bg-primary)");
  });

  it("clears row colours except the selected row's, and keeps the heading opaque", () => {
    expect(TABLE_CLASS).toContain("[&_tr:not([data-state=selected])]:bg-transparent!");
    expect(TABLE_CLASS).toContain("[&_tr[data-state=selected]]:bg-primary/10!");
    expect(TABLE_CLASS).toContain("[&_thead]:bg-card!");
  });
});
