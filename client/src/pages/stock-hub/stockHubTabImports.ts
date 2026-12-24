/** Each Stock tab is its own download; lazyPages starts the open one together with the hub. */
export const stockHubTabImports = {
  items: () => import("@/pages/stock-hub/StockItems"),
  query: () => import("@/pages/StockQuery"),
  offload: () => import("@/pages/stock-hub/OffloadItemSearch"),
  otw: () => import("@/pages/stockotw/StockOTW"),
};
