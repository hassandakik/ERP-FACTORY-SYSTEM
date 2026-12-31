import type { StockReportTotals, StockSummaryProfitabilityReport } from "@shared/stockSummaryProfitability";
import { stockSummaryProfitabilityText as text } from "@/i18n/catalog/stock-summary-profitability";
import { formatDate, formatDateTime } from "@/lib/format";
import type { ExportCell, ExportColumn, ExportFile, ExportRow } from "./exportFileParts";
import {
  REPORT_COLUMNS,
  SECTION_LABELS,
  shownSections,
  type ReportColumn,
  type SectionKey,
} from "./stockSummaryColumns";
import { reportNotes } from "./stockSummaryNotes";
import { reportTableRows, type ReportTableRow, type ReportView } from "./stockSummaryRows";
import { STATUS_LABELS } from "./StockSummaryVerification";

/** What is open on the screen. An export of this view shows the same rows and columns. */
export interface ReportScreen {
  view: ReportView;
  sections: ReadonlySet<SectionKey>;
  openRows: ReadonlySet<string>;
}

/** The columns on the screen; a closed section has one column and only the name of the section above it. */
export function shownColumns(open: ReadonlySet<SectionKey>, totals: StockReportTotals) {
  return shownSections(open, totals).flatMap((section) =>
    section.columns.map((column): { column: ReportColumn; heading: ExportColumn } => {
      const name = text(SECTION_LABELS[section.key]);
      return { column, heading: { label: section.open ? `${name} · ${text(column.label)}` : name, kind: column.kind } };
    })
  );
}

export const exportCells = (columns: readonly ReportColumn[], totals: StockReportTotals, currency: string) =>
  columns.map((column): ExportCell => ({
    text: column.text(totals, currency),
    amount: column.amount(totals),
    unit: column.unit?.(totals),
  }));

export const exportWords = () => ({
  notes: text("stock-summary-profitability.notesTitle"),
  unit: text("stock-summary-profitability.unit"),
  group: text("stock-summary-profitability.stockGroup"),
});

/** Whose figures these are, and for which days. */
export const reportScope = (report: StockSummaryProfitabilityReport) =>
  `${report.companies.map((company) => company.name).join(", ")} · ${periodText(report.startDate, report.endDate)}`;

export const periodText = (from: string, to: string) => `${formatDate(from)} – ${formatDate(to)}`;

/** Every group with every item and every column, for a reader who wants all of it in one file. */
export const wholeReport = (report: StockSummaryProfitabilityReport, view: ReportView): ReportScreen => ({
  view,
  sections: new Set(REPORT_COLUMNS.map((column) => column.section)),
  openRows: new Set(reportTableRows(report, view).map((row) => row.key)),
});

export function reportExport(
  report: StockSummaryProfitabilityReport,
  screen: ReportScreen,
  filters: ExportFile["filters"]
): ExportFile {
  const { view, sections, openRows } = screen;
  const shown = shownColumns(sections, report.totals);
  const columns = shown.map(({ column }) => column);
  const cells = (totals: StockReportTotals) => exportCells(columns, totals, report.currency);
  const line = (row: ReportTableRow, parent?: string): ExportRow => ({
    cells: [{ text: row.name }, { text: row.detail }, ...cells(row.totals)],
    ...(parent === undefined ? { strong: true } : { parent }),
  });
  const heading = text(
    view === "groups" ? "stock-summary-profitability.stockGroup" : "stock-summary-profitability.companyLocation"
  );
  return {
    title: text("stock-summary-profitability.title"),
    subtitle: reportScope(report),
    currency: report.currency,
    period: { from: report.startDate, to: report.endDate },
    filters: [
      ...filters,
      { label: text("stock-summary-profitability.result"), value: text(STATUS_LABELS[report.status]) },
      {
        label: text("stock-summary-profitability.generated"),
        value: formatDateTime(report.generatedAt),
      },
    ],
    notes: reportNotes(report, view),
    tables: [
      {
        title: text(
          view === "groups" ? "stock-summary-profitability.byGroup" : "stock-summary-profitability.byLocation"
        ),
        columns: [
          { label: heading, kind: "text" },
          { label: text("stock-summary-profitability.detail"), kind: "text" },
          ...shown.map(({ heading: column }) => column),
        ],
        rows: reportTableRows(report, view).flatMap((row) => [
          line(row),
          ...(openRows.has(row.key) ? row.children.map((child) => line(child, row.name)) : []),
        ]),
        total: [{ text: text("stock-summary-profitability.total") }, { text: "" }, ...cells(report.totals)],
      },
    ],
    words: { ...exportWords(), group: heading },
  };
}
