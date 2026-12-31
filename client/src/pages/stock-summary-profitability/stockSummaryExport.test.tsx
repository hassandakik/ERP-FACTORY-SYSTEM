import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { StockReportDetail, StockReportTotals } from "@shared/stockSummaryProfitability";
import { createPdf } from "./exportPdf";
import { excelSheets, printHtml } from "./exportTables";
import { breakdownTable, categoryText, linesTable } from "./stockSummaryDetail";
import { referencePath } from "./StockSummaryDetailDialog";
import { reportExport, wholeReport, type ReportScreen } from "./stockSummaryExport";
import { reportTableRows } from "./stockSummaryRows";
import { StockSummaryTable } from "./StockSummaryTable";
import { report, totals } from "./stockSummaryTestReport";

vi.mock("@/hooks/use-table-prefs", () => ({ useTablePrefs: () => ({ prefs: {}, setPrefs: vi.fn() }) }));

const screenOf = (over: Partial<ReportScreen> = {}): ReportScreen => ({
  ...{ view: "groups", sections: new Set(["closing", "profit"]), openRows: new Set(["group:AJ"]) },
  ...over,
});

function shownTexts(view: ReportScreen): string[][] {
  const data = report();
  render(
    <StockSummaryTable
      report={data}
      rows={reportTableRows(data, "groups")}
      view="groups"
      companyId={1}
      sections={view.sections}
      onSections={vi.fn()}
      openRows={view.openRows}
      onOpenRows={vi.fn()}
      onOpenAmount={vi.fn()}
    />
  );
  const rows = within(screen.getByTestId("table-stock-summary")).getAllByRole("row");
  return rows
    .map((row) => within(row).queryAllByRole("cell").slice(1))
    .map((cells) => cells.map((cell) => cell.textContent ?? ""))
    .filter((cells) => cells.length);
}

describe("exports of the report", () => {
  it("hold the rows, columns and texts of the screen", () => {
    const view = screenOf();
    const [table] = reportExport(report(), view, []).tables;
    const exported = [...table.rows.map((row) => row.cells), table.total ?? []];
    expect(exported.map((cells) => cells.slice(2).map((cell) => cell.text))).toEqual(shownTexts(view));
  });

  it("put exact figures and units in Excel, and the whole report when asked", () => {
    const [sheet] = excelSheets(reportExport(report(), screenOf(), []));
    const headers = sheet.columns.map((column) => column.header);
    expect(headers).toContain("Closing · Quantity · Unit");
    const item = sheet.rows[1];
    const cell = (header: string) => item[`c${headers.indexOf(header)}`];
    expect([cell("Closing · Quantity"), cell("Closing · Quantity · Unit"), cell("Closing · Value")]).toEqual([
      ...[2, "BL", 110],
    ]);
    expect(item.c0).toBe("AJ");
    const whole = reportExport(report(), wholeReport(report(), "groups"), []).tables[0];
    expect(whole.columns).toHaveLength(2 + 12 + 4);
  });

  it("name the filters and notes, and escape names on paper", () => {
    const data = report({ profitExcludedCompanyIds: [] });
    data.groups[0].name = "A<b>";
    const file = reportExport(data, screenOf(), [{ label: "Locations", value: "Main" }]);
    const html = printHtml(file, true);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("Locations: Main");
    expect(html).toContain("A&lt;b&gt;");
  });

  it("make a PDF with every row", async () => {
    const doc = await createPdf(reportExport(report(), screenOf(), []), false);
    expect(doc.getNumberOfPages()).toBe(1);
    expect(doc.output("arraybuffer").byteLength).toBeGreaterThan(2000);
  });
});

describe("the detail of an amount", () => {
  const period = (name: string, own: StockReportTotals) => ({ period: name, ...own });
  const detail: StockReportDetail = {
    ...{ currency: "USD", totals: totals("20"), categories: [], lineCount: 1 },
    locations: [{ companyId: 1, locationId: 5, name: "Main", totals: totals("20") }],
    periods: [period("2026-12", totals("20"))],
    lines: [
      {
        ...{ key: "1:x", companyId: 1, companyName: "North", day: "2026-12-05", locationName: "Main", code: "A9" },
        ...{ name: "Coat", category: "sale", quantity: "2", uom: "BL", value: "40", netSales: "60" },
        ...{ costOfGoodsSold: "40", grossProfit: null, references: [{ kind: "voucher", id: 7, label: "S-7" }] },
      },
    ],
  };
  const opened = (section: "profit" | "closing") => ({ row: { key: "", name: "Total" }, section });

  it("gives sales, cost and profit where the profit was opened", () => {
    const [row] = linesTable(detail, opened("profit")).rows;
    expect(row.cells.map((cell) => cell.text)).toEqual([
      ...["12/05/2026", "S-7", "Sale", "A9 · Coat", "Main", "2 BL", "$60.00", "$40.00", "—"],
    ]);
  });

  it("names a month in words and ends on the row's own total", () => {
    const table = breakdownTable(detail, "month", opened("closing"));
    expect(table.rows[0].cells[0].text).toBe("December 2026");
    expect(table.total?.slice(1)).toEqual(table.rows[0].cells.slice(1));
  });

  it("opens a document in the part of the application its company uses", () => {
    const voucher = { kind: "voucher", id: 7, label: "" } as const;
    expect(["erp", "factory", "properties"].map((type) => referencePath(voucher, type))).toEqual([
      ...["/voucher-detail/7", "/factory/voucher-detail/7", "/properties/voucher-detail/7"],
    ]);
    expect(referencePath({ kind: "raw-material", id: 1, label: "" }, "factory")).toBeNull();
    expect(categoryText("evidence:silent-production")).toBe("Stock ledger entry");
  });
});
