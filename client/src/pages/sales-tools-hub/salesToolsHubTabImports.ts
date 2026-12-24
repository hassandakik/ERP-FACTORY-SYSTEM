/** Each Sales Tools tab is its own download; lazyPages starts the open one together with the hub. */
export const salesToolsHubTabImports = {
  daybook: () => import("@/pages/pos/POSDaybook"),
  transfers: () => import("@/pages/sales-tools-hub/StockTransfers"),
  pricelist: () => import("@/pages/pos/POSPriceList"),
  replacement: () => import("@/pages/item-replacement/POSItemReplacement"),
};
