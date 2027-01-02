/** Addresses the factory stock entry and pending bale screens read, write and refresh. */
export const STOCK_ENTRY_PATHS = {
  entry: "/api/factory/stock-entry",
  pending: "/api/factory/stock-entry/pending",
  inStock: "/api/factory/stock-entry/in-stock",
  loadingList: "/api/factory/customer-orders/loading-list",
  priorityScanConfigs: "/api/factory/customer-orders/loading-list/priority-scan-configs",
  priorityScanRoute: "/api/factory/customer-orders/loading-list/priority-scan-route",
} as const;

/** Production reports that count stocked and pending bales. */
export const PRODUCTION_REPORT_LISTS = [
  ["/api/factory/bales/daily-summary"],
  ["/api/factory/bales/stock-entry-history"],
  ["/api/factory/bales/stock-entry-history/group"],
  ["/api/factory/staff-tracking"],
  ["/api/factory/dashboard-kpis"],
  ["/api/factory/production-summary"],
  ["/api/factory/monthly-production-matrix"],
  ["/api/factory/monthly-production-matrix/bales"],
  ["/api/factory/monthly-production-matrix/workers"],
];
