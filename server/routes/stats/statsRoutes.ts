import type { Express } from "express";
import { registerStatsNetProfitRoutes } from "./statsNetProfitRoutes";
import { registerStatsNetPositionRoutes } from "./statsNetPositionRoutes";
import { registerGroupNetPositionRoutes } from "./groupNetPositionRoutes";
import { registerBackgroundExportJobRoutes } from "./registerBackgroundExportJobRoutes";
import { registerSalesReportBandwidthRoutes } from "./salesReportBandwidthRoutes";
import { registerStatsDataRoutes } from "./statsDataRoutes";
import { registerStatsSalesRoutes } from "./statsSalesRoutes";
import { registerStatsReportsRoutes } from "./statsReportsRoutes";
import { registerAgingReportRoutes } from "./agingReportRoutes";
import { registerStatsCountryActivityRoutes } from "./statsCountryActivityRoutes";
import { registerStatsMultiCurrencyRoutes } from "./statsMultiCurrencyRoutes";
import { registerStockInSalesReportRoutes } from "./stockInSalesReportRoutes";
import { registerStockSummaryRoutes } from "./stock-summary-profitability/registerStockSummaryRoutes";
import { registerItemMarketAnalysisRoutes } from "./itemMarketAnalysisRoutes";
import { registerGoldenCoastResidualEquityProjection } from "./goldenCoastResidualEquityProjection";

export function registerStatsRoutes(app: Express) {
  // Golden Coast's Phase 17 balance-sheet projection must be registered before
  // the live cash/bank translation middleware. Express response wrappers unwind
  // in reverse order, so the currency layer runs first and Golden Coast then
  // performs the final Assets - Liabilities = Equity reconciliation on the
  // translated totals. Ordinary companies pass through unchanged.
  registerGoldenCoastResidualEquityProjection(app);
  registerStatsMultiCurrencyRoutes(app);
  registerStatsNetProfitRoutes(app);
  registerStatsNetPositionRoutes(app);
  registerGroupNetPositionRoutes(app);
  // Status/download of background exports started by ?async=1 (group net position first).
  registerBackgroundExportJobRoutes(app);
  // The built Sales Report list, drill-down, and comparison pages request the
  // compact SQL-aggregated endpoints (see build/viteSalesReportInvalidationPlugin.ts,
  // which applies that transform unconditionally), so they must be mounted by
  // this registry — the one the server actually uses — and before the legacy raw
  // /api/sales-report route below.
  registerSalesReportBandwidthRoutes(app);
  registerStatsDataRoutes(app);
  registerStatsSalesRoutes(app);
  registerStockInSalesReportRoutes(app);
  registerStockSummaryRoutes(app);
  registerItemMarketAnalysisRoutes(app);
  registerStatsReportsRoutes(app);
  registerAgingReportRoutes(app);
  registerStatsCountryActivityRoutes(app);
}
