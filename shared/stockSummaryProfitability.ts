/**
 * The Stock Summary & Profitability report as the server sends it.
 *
 * Every amount is an exact decimal string worked out on the server. Screens,
 * exports and prints show these strings and never add them up again, so all of
 * them show the same figures. `null` means "not known", never zero.
 */
export type StockReportSource = "erp" | "factory" | "retail" | "trading";
export type StockReportStatus = "verified" | "discrepancy" | "incomplete";

/** Quantities in different units are never added together. */
export interface StockQuantity {
  uom: string;
  quantity: string;
}

export interface StockFlow {
  quantities: StockQuantity[];
  value: string;
  /** Value of one unit; null without a quantity, or when units differ. */
  rate: string | null;
}

export interface StockSalesTotals {
  /** Quantities sold less quantities returned, per unit. */
  netQuantities: StockQuantity[];
  grossSales: string | null;
  returns: string | null;
  netSales: string | null;
  costOfGoodsSold: string | null;
  grossProfit: string | null;
  /** Per cent of net sales; null when there are no net sales. */
  marginPercent: string | null;
  /** Only when everything sold is counted in one unit. */
  averageSellingPrice: string | null;
  profitPerUnit: string | null;
  /** Sold or returned lines whose cost was never recorded, or is zero. */
  missingCostLines: number;
}

export interface StockReportTotals {
  opening: StockFlow;
  inwards: StockFlow;
  outwards: StockFlow;
  /** Corrections and value-only changes: neither a receipt nor an issue. */
  adjustments: StockFlow;
  closing: StockFlow;
  sales: StockSalesTotals;
}

export interface StockReportItem {
  key: string;
  companyId: number;
  itemId: number;
  code: string;
  name: string;
  uom: string;
  totals: StockReportTotals;
}

export interface StockReportGroup {
  key: string;
  name: string;
  totals: StockReportTotals;
  items: StockReportItem[];
}

export interface StockReportLocation {
  companyId: number;
  locationId: number | null;
  name: string;
  /** Includes transfers to and from other locations of the selection. */
  totals: StockReportTotals;
}

/** What the inwards and outwards consist of, transfers inside the selection included. */
export interface StockReportCategory {
  category: string;
  quantities: StockQuantity[];
  value: string;
}

export type StockReportCheckKey =
  | "stock-quantity"
  | "stock-value"
  | "unitemized-value"
  | "sales-ledger"
  | "returns-ledger"
  | "cost-of-sales"
  | "cost-coverage"
  | "valuation-anomalies"
  | "factory-live-stock"
  | "trading-ledger"
  | "history-coverage"
  | "inventory-ledger"
  | "negative-stock"
  | "late-entries";

export interface StockReportCheck {
  key: StockReportCheckKey;
  /** "information" is a fact to know that is neither right nor wrong. */
  status: StockReportStatus | "not-applicable" | "information";
  /** What the report shows, and what the other source says. */
  expected: string | null;
  actual: string | null;
  difference: string | null;
  /** How many rows, vouchers or lines the check found wanting. */
  count: number;
}

export type StockReportUnavailableReason = "history-not-recorded" | "no-location" | "not-started";

export interface StockReportCompany {
  companyId: number;
  name: string;
  companyType: string;
  source: StockReportSource;
  currency: string;
  /** False when the whole report of this company could not be worked out. */
  available: boolean;
  unavailableReason: StockReportUnavailableReason | null;
  /** The company's own today: nothing dated after it is counted. */
  today: string;
  /** The first day a period of this company can start, when an earlier one was asked for. */
  availableFrom: string | null;
  /**
   * Supplier-partner sales belong to the supplier, not to the company. Their
   * margin is information for management and stays out of a total that also
   * holds other companies.
   */
  profitBasis: "own-sales" | "supplier-partner";
  status: StockReportStatus;
  totals: StockReportTotals;
  inwardsByCategory: StockReportCategory[];
  outwardsByCategory: StockReportCategory[];
  checks: StockReportCheck[];
  warnings: string[];
}

export interface StockSummaryProfitabilityReport {
  startDate: string;
  endDate: string;
  generatedAt: string;
  currency: string;
  status: StockReportStatus;
  totals: StockReportTotals;
  /** Companies whose margin was left out of `totals.sales`. */
  profitExcludedCompanyIds: number[];
  /**
   * Proven sales from one chosen company to another. They are part of the
   * totals. Null when there are none.
   */
  tradeBetweenCompanies: { netSales: string | null; grossProfit: string | null; documents: number } | null;
  companies: StockReportCompany[];
  locations: StockReportLocation[];
  groups: StockReportGroup[];
  /** Every group of the chosen companies and locations, whatever the filter shows. */
  groupOptions: { key: string; name: string }[];
}

/** Groups the factory has no name for; the screen and the exports translate them. */
export const STOCK_REPORT_RAW_GROUP = "factory:raw-material";
export const STOCK_REPORT_WIP_GROUP = "factory:work-in-progress";

/** What the user may choose from. */
export interface StockReportOptions {
  activeCompanyId: number;
  companies: { companyId: number; name: string; companyType: string; locations: { id: number; name: string }[] }[];
}

/** Which amounts of a row are opened. "all" is every movement behind the closing balance. */
export const STOCK_DETAIL_SECTIONS = ["all", "inwards", "outwards", "adjustments", "profit"] as const;
export type StockDetailSection = (typeof STOCK_DETAIL_SECTIONS)[number];
export const STOCK_DETAIL_PERIODS = ["day", "month", "year"] as const;
export type StockDetailPeriod = (typeof STOCK_DETAIL_PERIODS)[number];

/** The most lines one request gives: enough for an export of any row, and a limit for the server. */
export const STOCK_DETAIL_MAX_LINES = 20_000;

export interface StockReportReference {
  kind: "voucher" | "container" | "movement" | "factory-order" | "retail-sale" | "raw-material" | "mix-batch";
  id: number;
  label: string;
}

/** One source line, with the sign its column gives it. */
export interface StockReportDetailLine {
  key: string;
  companyId: number;
  companyName: string;
  day: string;
  locationName: string;
  code: string;
  name: string;
  category: string;
  quantity: string;
  uom: string;
  value: string;
  /** Null when the line is no sale, or when the amount was not saved. */
  netSales: string | null;
  costOfGoodsSold: string | null;
  grossProfit: string | null;
  references: StockReportReference[];
}

export interface StockReportDetailPeriod extends StockReportTotals {
  /** YYYY-MM-DD, YYYY-MM or YYYY. A period without a movement is not listed. */
  period: string;
}

export interface StockReportDetail {
  currency: string;
  /** The same figures as the row that was opened. */
  totals: StockReportTotals;
  locations: StockReportLocation[];
  categories: (StockReportCategory & { section: "inwards" | "outwards" | "adjustments" })[];
  periods: StockReportDetailPeriod[];
  lines: StockReportDetailLine[];
  lineCount: number;
}
