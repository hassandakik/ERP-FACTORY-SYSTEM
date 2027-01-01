import type Decimal from "decimal.js";
import type { StockReportCheck, StockReportSource } from "@shared/stockSummaryProfitability";

export interface ReportAmount {
  quantity: Decimal;
  value: Decimal;
}

/** Commercial amounts of actual sales only; transfers and consumption never reach it. */
export interface ReportSales {
  soldQuantity: Decimal;
  returnedQuantity: Decimal;
  grossSales: Decimal | null;
  returns: Decimal | null;
  /** Cost of what was sold less the cost of what came back. */
  costOfGoodsSold: Decimal | null;
  missingCostLines: number;
}

/** What an item is and where it lies. */
export interface ReportPlace {
  locationId: number | null;
  locationName: string;
  itemId: number;
  /** Tells apart items of different ledgers that share a number, e.g. raw material and bales. */
  itemKind: string;
  code: string;
  name: string;
  groupName: string;
  uom: string;
}

/**
 * Which column a line belongs to. The two `internal` ones are the ends of a
 * transfer inside the selection: shown per location, left out of other totals.
 */
export type ReportDirection = "inwards" | "outwards" | "internalIn" | "internalOut" | "adjustments";

/** One source line. Rows, categories, periods and drill-down are all made from these. */
export interface ReportLine extends ReportAmount {
  place: ReportPlace;
  direction: ReportDirection;
  category: string;
  day: string;
  /** Unique in the company: source table and line. */
  sourceKey: string;
  voucherId: number | null;
  /** Another document the line can be opened from. */
  document: { kind: "factory-order" | "retail-sale" | "raw-material" | "mix-batch"; id: number; label: string } | null;
  sales: ReportSales | null;
}

export interface ReportRow {
  companyId: number;
  place: ReportPlace;
  opening: ReportAmount;
  inwards: ReportAmount;
  outwards: ReportAmount;
  internalIn: ReportAmount;
  internalOut: ReportAmount;
  adjustments: ReportAmount;
  closing: ReportAmount;
  sales: ReportSales;
}

/** What each kind of company hands to the report. Always the whole company scope, before item filters. */
export interface CompanyReportData {
  source: StockReportSource;
  opening: { place: ReportPlace; amount: ReportAmount }[];
  lines: ReportLine[];
  checks: StockReportCheck[];
  /** Invoices to other chosen companies, with those companies: goods that stay inside the selection. */
  groupSales?: ReadonlyMap<number, ReadonlySet<number>>;
  warnings: string[];
}
