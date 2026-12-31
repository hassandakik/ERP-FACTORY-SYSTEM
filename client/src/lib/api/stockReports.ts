import type { ApiEndpoint } from "./endpoints";

const report = <TPath extends `/api/reports/${string}`>(path: TPath): ApiEndpoint<TPath> => ({ path });

/** The stock and sales reports; part of `API.reports`. */
export const STOCK_REPORT_API = {
  stockInSales: report("/api/reports/stock-in-sales"),
  stockInSalesDetail: report("/api/reports/stock-in-sales/detail"),
  stockSummaryProfitability: report("/api/reports/stock-summary-profitability"),
  stockSummaryProfitabilityDetail: report("/api/reports/stock-summary-profitability/detail"),
  stockSummaryProfitabilityOptions: report("/api/reports/stock-summary-profitability/options"),
};
