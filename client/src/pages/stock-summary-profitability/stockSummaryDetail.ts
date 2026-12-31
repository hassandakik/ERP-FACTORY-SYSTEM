import type {
  StockDetailSection,
  StockReportDetail,
  StockReportDetailLine,
  StockReportDetailPeriod,
  StockSummaryProfitabilityReport,
} from "@shared/stockSummaryProfitability";
import {
  stockSummaryProfitabilityText as text,
  type StockSummaryProfitabilityMessageKey,
} from "@/i18n/catalog/stock-summary-profitability";
import { formatDate, formatDatePattern } from "@/lib/format";
import type { ExportCell, ExportColumn, ExportFile, ExportTable } from "./exportFileParts";
import { moneyText, quantityText, SECTION_LABELS, type SectionKey } from "./stockSummaryColumns";
import { exportCells, exportWords, reportScope, shownColumns } from "./stockSummaryExport";
import type { ReportTableRow } from "./stockSummaryRows";

/** The amount the reader pressed: a row of the report, and one of its sections. */
export interface OpenedAmount {
  row: Pick<ReportTableRow, "key" | "name">;
  section: SectionKey;
}

export type DetailView = "lines" | "day" | "month" | "year" | "locations";

export const openedTitle = ({ row, section }: OpenedAmount) => `${row.name} · ${text(SECTION_LABELS[section])}`;

/** A balance has no movements of its own: it opens every movement of the row. */
export const detailSection = (section: SectionKey): StockDetailSection =>
  section === "opening" || section === "closing" ? "all" : section;

const CATEGORIES: Record<string, StockSummaryProfitabilityMessageKey> = {
  "back-in-stock": "stock-summary-profitability.categories.back-in-stock",
  consumption: "stock-summary-profitability.categories.consumption",
  "container-offload": "stock-summary-profitability.categories.container-offload",
  "cost-change": "stock-summary-profitability.categories.cost-change",
  "customer-return": "stock-summary-profitability.categories.customer-return",
  "debit-note": "stock-summary-profitability.categories.debit-note",
  dispatch: "stock-summary-profitability.categories.dispatch",
  "internal-transfer-in": "stock-summary-profitability.categories.transfer-in",
  "internal-transfer-out": "stock-summary-profitability.categories.transfer-out",
  "linked-receipt": "stock-summary-profitability.categories.linked-receipt",
  "mix-made": "stock-summary-profitability.categories.mix-made",
  "mix-pressed": "stock-summary-profitability.categories.mix-pressed",
  "mix-put-back": "stock-summary-profitability.categories.mix-put-back",
  "negative-adjustment": "stock-summary-profitability.categories.negative-adjustment",
  "negative-offload": "stock-summary-profitability.categories.negative-offload",
  "other-issue": "stock-summary-profitability.categories.other-issue",
  "other-receipt": "stock-summary-profitability.categories.other-receipt",
  "positive-adjustment": "stock-summary-profitability.categories.positive-adjustment",
  production: "stock-summary-profitability.categories.production",
  purchase: "stock-summary-profitability.categories.purchase",
  "raw-put-back": "stock-summary-profitability.categories.raw-put-back",
  "raw-received": "stock-summary-profitability.categories.raw-received",
  "raw-used": "stock-summary-profitability.categories.raw-used",
  "refund-without-goods": "stock-summary-profitability.categories.refund-without-goods",
  removed: "stock-summary-profitability.categories.removed",
  repacked: "stock-summary-profitability.categories.repacked",
  sale: "stock-summary-profitability.categories.sale",
  "sale-cancelled": "stock-summary-profitability.categories.sale-cancelled",
  "sold-without-invoice": "stock-summary-profitability.categories.sold-without-invoice",
  "supplier-return": "stock-summary-profitability.categories.supplier-return",
  "transfer-in": "stock-summary-profitability.categories.transfer-in",
  "transfer-out": "stock-summary-profitability.categories.transfer-out",
  waste: "stock-summary-profitability.categories.waste",
};

/** The stock ledger's own entries (revaluations and the like) have many technical names and one plain one. */
export const categoryText = (category: string) =>
  text(CATEGORIES[category] ?? "stock-summary-profitability.categories.ledger-entry");

export interface LineColumn {
  id: string;
  heading: ExportColumn;
  cell: (line: StockReportDetailLine) => ExportCell;
}

const words = (
  id: string,
  label: StockSummaryProfitabilityMessageKey,
  read: (line: StockReportDetailLine) => string
): LineColumn => ({ id, heading: { label: text(label), kind: "text" }, cell: (line) => ({ text: read(line) }) });

const money = (
  id: "value" | "netSales" | "costOfGoodsSold" | "grossProfit",
  label: StockSummaryProfitabilityMessageKey,
  currency: string
): LineColumn => ({
  id,
  heading: { label: text(label), kind: "money" },
  cell: (line) => ({ text: moneyText(line[id], currency), amount: line[id] }),
});

/** The columns of the movements; sales, cost and profit where the profit was opened. */
export function lineColumns(section: StockDetailSection, currency: string, severalCompanies: boolean): LineColumn[] {
  return [
    words("day", "stock-summary-profitability.date", (line) => formatDate(line.day)),
    words("document", "stock-summary-profitability.document", (line) =>
      line.references.map((reference) => reference.label).join(" · ")
    ),
    words("category", "stock-summary-profitability.movement", (line) => categoryText(line.category)),
    words("item", "stock-summary-profitability.item", (line) =>
      [line.code, line.name].filter((part, index, all) => part && all.indexOf(part) === index).join(" · ")
    ),
    words("location", "stock-summary-profitability.location", (line) =>
      severalCompanies ? `${line.locationName} · ${line.companyName}` : line.locationName
    ),
    {
      id: "quantity",
      heading: { label: text("stock-summary-profitability.quantity"), kind: "quantity" },
      cell: ({ uom, quantity }) => ({
        text: quantityText(Number(quantity) ? [{ uom, quantity }] : []),
        amount: quantity,
        unit: uom,
      }),
    },
    ...(section === "profit"
      ? [
          money("netSales", "stock-summary-profitability.netSales", currency),
          money("costOfGoodsSold", "stock-summary-profitability.costOfSales", currency),
          money("grossProfit", "stock-summary-profitability.grossProfit", currency),
        ]
      : [money("value", "stock-summary-profitability.value", currency)]),
  ];
}

function periodName({ period }: StockReportDetailPeriod): string {
  if (period.length === 10) return formatDate(period);
  return period.length === 7 ? formatDatePattern(`${period}-01`, "MMMM yyyy") : period;
}

/** The report's own columns for each day, month, year or location of the opened row. */
export function breakdownTable(detail: StockReportDetail, view: DetailView, opened: OpenedAmount): ExportTable {
  const shown = shownColumns(new Set([opened.section]), detail.totals);
  const columns = shown.map(({ column }) => column);
  const byLocation = view === "locations";
  const names = byLocation
    ? detail.locations.map((location) => ({ name: location.name, totals: location.totals }))
    : detail.periods.map((period) => ({ name: periodName(period), totals: period }));
  return {
    title: text(VIEW_LABELS[view]),
    columns: [
      {
        label: text(byLocation ? "stock-summary-profitability.location" : "stock-summary-profitability.period"),
        kind: "text",
      },
      ...shown.map(({ heading }) => heading),
    ],
    rows: names.map(({ name, totals }) => ({
      cells: [{ text: name }, ...exportCells(columns, totals, detail.currency)],
    })),
    total: [
      { text: text("stock-summary-profitability.total") },
      ...exportCells(columns, detail.totals, detail.currency),
    ],
  };
}

export function linesTable(detail: StockReportDetail, opened: OpenedAmount): ExportTable {
  const columns = lineColumns(detailSection(opened.section), detail.currency, severalCompanies(detail));
  return {
    title: text(VIEW_LABELS.lines),
    columns: columns.map((column) => column.heading),
    rows: detail.lines.map((line) => ({ cells: columns.map((column) => column.cell(line)) })),
  };
}

export const severalCompanies = (detail: StockReportDetail) =>
  new Set(detail.locations.map((location) => location.companyId)).size > 1;

export const VIEW_LABELS: Record<DetailView, StockSummaryProfitabilityMessageKey> = {
  lines: "stock-summary-profitability.movements",
  day: "stock-summary-profitability.byDay",
  month: "stock-summary-profitability.byMonth",
  year: "stock-summary-profitability.byYear",
  locations: "stock-summary-profitability.perLocation",
};

export function detailExport(
  detail: StockReportDetail,
  view: DetailView,
  opened: OpenedAmount,
  report: StockSummaryProfitabilityReport,
  filters: ExportFile["filters"]
): ExportFile {
  return {
    title: openedTitle(opened),
    subtitle: reportScope(report),
    currency: detail.currency,
    period: { from: report.startDate, to: report.endDate },
    filters,
    notes: [],
    tables: [view === "lines" ? linesTable(detail, opened) : breakdownTable(detail, view, opened)],
    words: exportWords(),
  };
}
