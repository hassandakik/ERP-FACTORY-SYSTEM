import {
  STOCK_REPORT_RAW_GROUP,
  STOCK_REPORT_WIP_GROUP,
  type StockReportTotals,
  type StockSummaryProfitabilityReport,
} from "@shared/stockSummaryProfitability";
import { stockSummaryProfitabilityText as text } from "@/i18n/catalog/stock-summary-profitability";

export type ReportView = "groups" | "locations";

export interface ReportTableRow {
  key: string;
  name: string;
  /** Item code, or the company of an item when several are shown. */
  detail: string;
  totals: StockReportTotals;
  children: ReportTableRow[];
}

/** The factory's own stages and items without a group have no stored name. */
export function groupName(name: string): string {
  if (name === STOCK_REPORT_RAW_GROUP) return text("stock-summary-profitability.rawMaterial");
  if (name === STOCK_REPORT_WIP_GROUP) return text("stock-summary-profitability.workInProgress");
  return name || text("stock-summary-profitability.noGroup");
}

function groupRows(report: StockSummaryProfitabilityReport): ReportTableRow[] {
  const companies = new Map(report.companies.map((company) => [company.companyId, company.name]));
  const several = report.companies.length > 1;
  return report.groups.map((group) => ({
    key: `group:${group.key}`,
    name: groupName(group.name),
    detail: "",
    totals: group.totals,
    children: group.items.map((item) => ({
      key: `item:${item.key}`,
      name: item.name || item.code,
      detail: [item.name ? item.code : "", several ? companies.get(item.companyId) : ""].filter(Boolean).join(" · "),
      totals: item.totals,
      children: [],
    })),
  }));
}

function locationRows(report: StockSummaryProfitabilityReport): ReportTableRow[] {
  return report.companies
    .filter((company) => company.available)
    .map((company) => ({
      key: `company:${company.companyId}`,
      name: company.name,
      detail: "",
      totals: company.totals,
      children: report.locations
        .filter((location) => location.companyId === company.companyId && location.locationId !== null)
        .map((location) => ({
          key: `location:${location.companyId}:${location.locationId}`,
          name: location.name,
          detail: "",
          totals: location.totals,
          children: [],
        })),
    }));
}

export const reportTableRows = (report: StockSummaryProfitabilityReport, view: ReportView): ReportTableRow[] =>
  view === "groups" ? groupRows(report) : locationRows(report);
