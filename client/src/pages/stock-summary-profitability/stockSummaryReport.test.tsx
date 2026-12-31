import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type {
  StockFlow,
  StockReportCompany,
  StockReportTotals,
  StockSummaryProfitabilityReport,
} from "@shared/stockSummaryProfitability";
import { quantityText, shownSections, type SectionKey } from "./stockSummaryColumns";
import { reportNotes } from "./stockSummaryNotes";
import { reportTableRows } from "./stockSummaryRows";
import { StockSummaryTable } from "./StockSummaryTable";
import { locationChoices, reportQuery } from "./useStockSummaryReport";

vi.mock("@/hooks/use-table-prefs", () => ({ useTablePrefs: () => ({ prefs: {}, setPrefs: vi.fn() }) }));

const flow = (value: string, quantity = "2"): StockFlow => ({
  quantities: Number(quantity) ? [{ uom: "BL", quantity }] : [],
  value,
  rate: Number(quantity) ? String(Number(value) / Number(quantity)) : null,
});
const totals = (profit: string, adjustments = flow("0", "0")): StockReportTotals => ({
  opening: flow("100"),
  inwards: flow("50"),
  outwards: flow("40"),
  adjustments,
  closing: flow("110"),
  sales: {
    ...{ netQuantities: [], grossSales: "60", returns: "0", netSales: "60", costOfGoodsSold: "40" },
    ...{ grossProfit: profit, marginPercent: "33.333333", averageSellingPrice: null, profitPerUnit: null },
    missingCostLines: 0,
  },
});
const company = (companyId: number, name: string, over: Partial<StockReportCompany> = {}): StockReportCompany => ({
  ...{ companyId, name, companyType: "erp", source: "erp", currency: "USD", available: true },
  ...{ unavailableReason: null, availableFrom: null, profitBasis: "own-sales", status: "verified" },
  ...{ totals: totals("20"), inwardsByCategory: [], outwardsByCategory: [], checks: [], warnings: [] },
  ...over,
});
const report = (over: Partial<StockSummaryProfitabilityReport> = {}): StockSummaryProfitabilityReport => ({
  ...{ startDate: "2026-12-01", endDate: "2026-12-31", generatedAt: "2026-12-31T10:00:00Z", currency: "USD" },
  ...{ status: "verified", totals: totals("20"), profitExcludedCompanyIds: [], tradeBetweenCompanies: null },
  companies: [company(1, "North")],
  locations: [{ companyId: 1, locationId: 5, name: "Main", totals: totals("20") }],
  groups: [
    {
      ...{ key: "AJ", name: "AJ", totals: totals("-3") },
      items: [{ key: "1:item:9", companyId: 1, itemId: 9, code: "A9", name: "Coat", uom: "BL", totals: totals("-3") }],
    },
    { key: "FACTORY:RAW-MATERIAL", name: "factory:raw-material", totals: totals("0"), items: [] },
  ],
  groupOptions: [],
  ...over,
});

function Harness({ data }: { data: StockSummaryProfitabilityReport }) {
  const [sections, setSections] = useState<ReadonlySet<SectionKey>>(new Set());
  return (
    <StockSummaryTable
      report={data}
      rows={reportTableRows(data, "groups")}
      view="groups"
      companyId={1}
      sections={sections}
      onSections={setSections}
    />
  );
}

describe("stock summary report table", () => {
  it("opens a group into its items and a section into quantity, rate and value", () => {
    render(<Harness data={report()} />);
    expect(screen.queryByText("Coat")).toBeNull();
    fireEvent.click(within(screen.getByTestId("row-group:AJ")).getByRole("button"));
    expect(screen.getByText("Coat")).toBeTruthy();
    expect(screen.queryByTestId("cell-group:AJ-closing-quantity")).toBeNull();
    fireEvent.click(screen.getByTestId("button-section-closing"));
    expect(screen.getByTestId("cell-group:AJ-closing-quantity").textContent).toBe("2 BL");
    expect(screen.getByTestId("cell-group:AJ-closing-rate").textContent).toBe("$55.00");
    expect(screen.getByTestId("total-closing-value").textContent).toBe("$110.00");
  });

  it("marks a loss and names the factory's own stages", () => {
    render(<Harness data={report()} />);
    expect(screen.getByTestId("cell-group:AJ-gross-profit").className).toContain("text-destructive");
    expect(screen.getByTestId("total-gross-profit").className).not.toContain("text-destructive");
    expect(screen.getByText("Raw material")).toBeTruthy();
  });

  it("shows adjustments only when there are any", () => {
    const keys = (value: StockReportTotals) => shownSections(new Set(), value).map((section) => section.key);
    expect(keys(totals("1"))).not.toContain("adjustments");
    expect(keys(totals("1", flow("-5", "0")))).toContain("adjustments");
  });

  it("lists different units side by side", () => {
    expect(
      quantityText([
        { uom: "BL", quantity: "1200" },
        { uom: "KG", quantity: "3.5" },
      ])
    ).toBe("1,200 BL · 3.5 KG");
    expect(quantityText([])).toBe("0");
  });

  it("groups locations under their company, without a line for a factory's only place", () => {
    const data = report({
      companies: [company(1, "North"), company(2, "Factory"), company(3, "Gone", { available: false })],
      locations: [
        { companyId: 1, locationId: 5, name: "Main", totals: totals("20") },
        { companyId: 2, locationId: null, name: "Factory", totals: totals("20") },
      ],
    });
    expect(reportTableRows(data, "locations").map((row) => [row.name, row.children.length])).toEqual([
      ["North", 1],
      ["Factory", 0],
    ]);
  });
});

describe("stock summary report notes", () => {
  it("says what the figures leave out", () => {
    const base = totals("20");
    const data = report({
      companies: [
        company(10, "Partner", { profitBasis: "supplier-partner" }),
        company(12, "Factory", {
          ...{ available: false, unavailableReason: "history-not-recorded", availableFrom: "2026-11-04" },
        }),
      ],
      profitExcludedCompanyIds: [10],
      tradeBetweenCompanies: { netSales: "1200", grossProfit: "200", documents: 2 },
      totals: { ...base, sales: { ...base.sales, missingCostLines: 1 } },
    });
    const notes = reportNotes(data, "locations");
    expect(notes).toHaveLength(5);
    expect(notes[0]).toContain("left out of the total");
    expect(notes[1]).toMatch(/Factory: .*11\/04\/2026/);
    expect(notes[3]).toMatch(/\$1,200\.00.*\$200\.00/);
    expect(notes[2]).toBe("1 sold line has no cost. The real profit is lower.");
  });
});

describe("stock summary report filters", () => {
  it("sends each group on its own, because a name can hold a comma", () => {
    const period = { preset: "custom", fromDate: "2026-12-01", toDate: "2026-12-31" } as const;
    const query = reportQuery(period, { companyIds: ["1", "7"], locationIds: [], groups: ["A, B", "C"] }, "coat");
    expect(query.getAll("group")).toEqual(["A, B", "C"]);
    expect([query.get("companyIds"), query.get("locationIds"), query.get("search")]).toEqual(["1,7", null, "coat"]);
  });

  it("offers the locations of the chosen companies and names the company when there are several", () => {
    const place = (id: number, name: string) => ({ id, name });
    const options = {
      activeCompanyId: 1,
      companies: [
        { companyId: 1, name: "North", companyType: "erp", locations: [place(5, "Main")] },
        { companyId: 2, name: "South", companyType: "erp", locations: [place(6, "Main")] },
      ],
    };
    expect(locationChoices(options, ["1"])).toEqual([{ id: 5, name: "Main" }]);
    expect(locationChoices(options, []).map((location) => location.name)).toEqual(["Main · North", "Main · South"]);
  });
});
