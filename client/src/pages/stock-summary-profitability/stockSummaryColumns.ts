import type { StockQuantity, StockReportTotals } from "@shared/stockSummaryProfitability";
import type { StockSummaryProfitabilityMessageKey } from "@/i18n/catalog/stock-summary-profitability";
import { formatMoney, formatPercent, formatQuantity } from "@/lib/format";

export type SectionKey = "opening" | "inwards" | "outwards" | "adjustments" | "closing" | "profit";

/**
 * One column of the report. The table, Excel, PDF and print all use this list
 * and the same text, so none of them can show another figure.
 */
export interface ReportColumn {
  id: string;
  section: SectionKey;
  label: StockSummaryProfitabilityMessageKey;
  kind: "money" | "quantity" | "percent";
  /** The exact amount, or null when it is not known or is not one number. */
  amount: (totals: StockReportTotals) => string | null;
  text: (totals: StockReportTotals, currency: string) => string;
  /** The unit of a quantity that is one figure. */
  unit?: (totals: StockReportTotals) => string | undefined;
  /** The column of the section that stays when it is closed. */
  main?: boolean;
}

const UNKNOWN = "—";

export const moneyText = (value: string | null, currency: string) =>
  value === null ? UNKNOWN : formatMoney(value, { currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const percentText = (value: string | null) => (value === null ? UNKNOWN : formatPercent(value));

/** Kilograms and bales are listed side by side, never added. */
export const quantityText = (quantities: readonly StockQuantity[]) =>
  quantities.length ? quantities.map(({ uom, quantity }) => `${formatQuantity(quantity)} ${uom}`).join(" · ") : "0";

const money = (
  id: string,
  section: SectionKey,
  label: ReportColumn["label"],
  amount: ReportColumn["amount"],
  main = false
): ReportColumn => ({
  ...{ id, section, label, amount, main, kind: "money" },
  text: (totals, currency) => moneyText(amount(totals), currency),
});

const quantity = (
  id: string,
  section: SectionKey,
  of: (totals: StockReportTotals) => readonly StockQuantity[]
): ReportColumn => ({
  ...{ id, section, label: "stock-summary-profitability.quantity", kind: "quantity" },
  amount: (totals) => (of(totals).length === 1 ? of(totals)[0].quantity : of(totals).length ? null : "0"),
  text: (totals) => quantityText(of(totals)),
  unit: (totals) => (of(totals).length === 1 ? of(totals)[0].uom : undefined),
});

const FLOWS = ["opening", "inwards", "outwards", "adjustments", "closing"] as const;

const flowColumns = FLOWS.flatMap((section) => [
  quantity(`${section}-quantity`, section, (totals) => totals[section].quantities),
  money(`${section}-rate`, section, "stock-summary-profitability.rate", (totals) => totals[section].rate),
  money(`${section}-value`, section, "stock-summary-profitability.value", (totals) => totals[section].value, true),
]);

export const REPORT_COLUMNS: readonly ReportColumn[] = [
  ...flowColumns,
  money("net-sales", "profit", "stock-summary-profitability.netSales", (totals) => totals.sales.netSales),
  money("cost-of-sales", "profit", "stock-summary-profitability.costOfSales", (totals) => totals.sales.costOfGoodsSold),
  money(
    "gross-profit",
    "profit",
    "stock-summary-profitability.grossProfit",
    (totals) => totals.sales.grossProfit,
    true
  ),
  {
    ...{ id: "margin", section: "profit", label: "stock-summary-profitability.margin", kind: "percent" },
    amount: (totals) => totals.sales.marginPercent,
    text: (totals) => percentText(totals.sales.marginPercent),
  },
];

export const SECTION_LABELS: Record<SectionKey, StockSummaryProfitabilityMessageKey> = {
  opening: "stock-summary-profitability.opening",
  inwards: "stock-summary-profitability.inwards",
  outwards: "stock-summary-profitability.outwards",
  adjustments: "stock-summary-profitability.adjustments",
  closing: "stock-summary-profitability.closing",
  profit: "stock-summary-profitability.profit",
};

export interface ShownSection {
  key: SectionKey;
  open: boolean;
  columns: ReportColumn[];
}

/** Adjustments get a column only when there are any: without it the balances would not add up. */
export function shownSections(open: ReadonlySet<SectionKey>, totals: StockReportTotals): ShownSection[] {
  const adjusted = Number(totals.adjustments.value) !== 0 || totals.adjustments.quantities.length > 0;
  return (Object.keys(SECTION_LABELS) as SectionKey[])
    .filter((key) => key !== "adjustments" || adjusted)
    .map((key) => ({
      key,
      open: open.has(key),
      columns: REPORT_COLUMNS.filter((column) => column.section === key && (open.has(key) || column.main)),
    }));
}

export const isNegative = (value: string | null) => value !== null && Number(value) < 0;
