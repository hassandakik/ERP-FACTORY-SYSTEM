/** Addresses the factory stock entry and pending bale screens read, write and refresh. */
export const STOCK_ENTRY_PATHS = {
  entry: "/api/factory/stock-entry",
  pending: "/api/factory/stock-entry/pending",
  inStock: "/api/factory/stock-entry/in-stock",
  dailySummary: "/api/factory/bales/daily-summary",
  loadingList: "/api/factory/customer-orders/loading-list",
  priorityScanConfigs: "/api/factory/customer-orders/loading-list/priority-scan-configs",
  priorityScanRoute: "/api/factory/customer-orders/loading-list/priority-scan-route",
} as const;
