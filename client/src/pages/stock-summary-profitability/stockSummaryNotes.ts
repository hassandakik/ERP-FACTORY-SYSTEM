import type { StockReportCompany, StockSummaryProfitabilityReport } from "@shared/stockSummaryProfitability";
import { stockSummaryProfitabilityText as text } from "@/i18n/catalog/stock-summary-profitability";
import { formatDate } from "@/lib/format";
import { moneyText } from "./stockSummaryColumns";

function companyNotes(company: StockReportCompany, excluded: ReadonlySet<number>): string[] {
  const name = { company: company.name };
  if (company.unavailableReason === "no-location") return [text("stock-summary-profitability.notes.noLocation", name)];
  if (company.unavailableReason === "history-not-recorded") {
    return [
      company.availableFrom
        ? text("stock-summary-profitability.notes.historyNotRecorded", {
            ...name,
            date: formatDate(company.availableFrom),
          })
        : text("stock-summary-profitability.notes.historyMissing", name),
    ];
  }
  if (company.source === "trading") return [text("stock-summary-profitability.notes.trading", name)];
  if (company.profitBasis !== "supplier-partner") return [];
  return [
    text(
      excluded.has(company.companyId)
        ? "stock-summary-profitability.notes.supplierPartner"
        : "stock-summary-profitability.notes.supplierPartnerAlone",
      name
    ),
  ];
}

/** What a reader must know before using the figures. Shown on the page and written in every export. */
export function reportNotes(report: StockSummaryProfitabilityReport, view: "groups" | "locations"): string[] {
  const excluded = new Set(report.profitExcludedCompanyIds);
  const trade = report.tradeBetweenCompanies;
  const missing = report.totals.sales.missingCostLines;
  return [
    ...report.companies.flatMap((company) => companyNotes(company, excluded)),
    ...(missing ? [text("stock-summary-profitability.notes.missingCost", { count: missing })] : []),
    ...(trade
      ? [
          text("stock-summary-profitability.notes.betweenCompanies", {
            sales: moneyText(trade.netSales, report.currency),
            profit: moneyText(trade.grossProfit, report.currency),
          }),
        ]
      : []),
    ...(view === "locations" ? [text("stock-summary-profitability.notes.transfers")] : []),
  ];
}
