/** One small report for the tests of this page. */
import type {
  StockFlow,
  StockReportCompany,
  StockReportTotals,
  StockSummaryProfitabilityReport,
} from "@shared/stockSummaryProfitability";

export const flow = (value: string, quantity = "2"): StockFlow => ({
  quantities: Number(quantity) ? [{ uom: "BL", quantity }] : [],
  value,
  rate: Number(quantity) ? String(Number(value) / Number(quantity)) : null,
});
export const totals = (profit: string, adjustments = flow("0", "0")): StockReportTotals => ({
  opening: flow("100"),
  inwards: flow("50"),
  outwards: flow("40"),
  adjustments,
  closing: flow("110"),
  sales: {
    ...{ netQuantities: [], grossSales: "60", returns: "0", netSales: "60", costOfGoodsSold: "40" },
    ...{ grossProfit: profit, marginPercent: "33.333333", averageSellingPrice: null, profitPerUnit: null },
    missingCostLines: 0,
  },
});
export const company = (
  companyId: number,
  name: string,
  over: Partial<StockReportCompany> = {}
): StockReportCompany => ({
  ...{ companyId, name, companyType: "erp", source: "erp", currency: "USD", available: true },
  ...{
    unavailableReason: null,
    today: "2026-12-31",
    availableFrom: null,
    profitBasis: "own-sales",
    status: "verified",
  },
  ...{ totals: totals("20"), inwardsByCategory: [], outwardsByCategory: [], checks: [], warnings: [] },
  ...over,
});
export const report = (over: Partial<StockSummaryProfitabilityReport> = {}): StockSummaryProfitabilityReport => ({
  ...{ startDate: "2026-12-01", endDate: "2026-12-31", generatedAt: "2026-12-31T10:00:00Z", currency: "USD" },
  ...{ status: "verified", totals: totals("20"), profitExcludedCompanyIds: [], tradeBetweenCompanies: null },
  companies: [company(1, "North")],
  locations: [{ companyId: 1, locationId: 5, name: "Main", totals: totals("20") }],
  groups: [
    {
      ...{ key: "AJ", name: "AJ", totals: totals("-3") },
      items: [{ key: "1:item:9", companyId: 1, itemId: 9, code: "A9", name: "Coat", uom: "BL", totals: totals("-3") }],
    },
    { key: "FACTORY:RAW-MATERIAL", name: "factory:raw-material", totals: totals("0"), items: [] },
  ],
  groupOptions: [],
  ...over,
});
