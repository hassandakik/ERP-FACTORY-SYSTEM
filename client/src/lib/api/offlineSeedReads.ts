/**
 * The reviewed business list/report GETs browser offline mode prepares for each
 * company type (client/src/lib/offline/offlineBackgroundCatalog.ts chooses
 * among them). Never enumerate the route manifest or replay arbitrary observed
 * URLs: some GET routes trigger external actions. Keep the actual screen path
 * in the key and in Factory access headers.
 */
export interface OfflineSeedRead {
  page: string;
  url: string;
}

export const OFFLINE_SEED_READS_ERP: readonly OfflineSeedRead[] = [
  { page: "/inventory", url: "/api/inventory" },
  { page: "/inventory", url: "/api/containers" },
  { page: "/stock", url: "/api/stock-items/light" },
  { page: "/stock", url: "/api/stock-groups" },
  { page: "/parties", url: "/api/customers" },
  { page: "/parties", url: "/api/suppliers" },
  { page: "/parties", url: "/api/offline-reports/customer-balances" },
  { page: "/parties", url: "/api/offline-reports/supplier-balances" },
  { page: "/accounts", url: "/api/offline-reports/account-balances" },
  { page: "/vouchers", url: "/api/ledger-accounts" },
  { page: "/daybook", url: "/api/daybook" },
  { page: "/net-position-details", url: "/api/stats/net-profit?stockAdjustments=1" },
  { page: "/net-position-details", url: "/api/stats/net-profit?stockAdjustments=1&reconcile=1" },
  { page: "/tracking", url: "/api/containers" },
  { page: "/", url: "/api/containers" },
];
export const OFFLINE_SEED_READS_POS: readonly OfflineSeedRead[] = [
  { page: "/pos", url: "/api/pos/drafts" },
  { page: "/pos", url: "/api/pos/price-list" },
  { page: "/pos-price-list", url: "/api/pos/price-list" },
  { page: "/pos-containers", url: "/api/pos/containers-otw" },
];
export const OFFLINE_SEED_READS_FACTORY: readonly OfflineSeedRead[] = [
  { page: "/factory/containers", url: "/api/factory/containers" },
  { page: "/factory/suppliers", url: "/api/factory/suppliers" },
  { page: "/factory/suppliers", url: "/api/factory/suppliers/with-balances" },
  { page: "/factory/bale-products", url: "/api/factory/bale-products" },
  { page: "/factory/bale-products", url: "/api/factory/categories" },
  { page: "/factory/raw-stock", url: "/api/factory/raw-stock" },
  { page: "/factory/daybook", url: "/api/factory/daybook" },
  { page: "/factory/production-summary", url: "/api/factory/production-summary" },
  { page: "/factory/monthly-production-matrix", url: "/api/factory/monthly-production-matrix" },
  { page: "/factory/net-position-details", url: "/api/factory/net-position" },
  { page: "/factory/sales/loadings", url: "/api/factory/customer-orders" },
  { page: "/factory/contacts", url: "/api/factory/customers" },
  { page: "/factory/accounts", url: "/api/ledger-accounts" },
];
export const OFFLINE_SEED_READS_RETAIL: readonly OfflineSeedRead[] = [
  { page: "/retail/inventory", url: "/api/retail/brands" },
  { page: "/retail/inventory", url: "/api/retail/styles" },
  { page: "/retail/inventory", url: "/api/retail/products-page" },
  { page: "/retail/pos", url: "/api/retail/products" },
  { page: "/retail/pos", url: "/api/pos/drafts" },
];
export const OFFLINE_SEED_READS_PROPERTIES: readonly OfflineSeedRead[] = [
  { page: "/properties/accounts", url: "/api/ledger-accounts" },
  { page: "/properties/vouchers", url: "/api/vouchers" },
  { page: "/properties/daybook", url: "/api/daybook" },
  { page: "/properties/containers", url: "/api/containers" },
  { page: "/properties/suppliers", url: "/api/suppliers" },
  { page: "/properties/rentals", url: "/api/properties/rental/units" },
  { page: "/properties/rentals", url: "/api/properties/rental/payments" },
  { page: "/properties/rentals", url: "/api/properties/rental/payments/scheduled" },
  { page: "/properties/net-position-details", url: "/api/stats/net-profit?stockAdjustments=1" },
];

/** The Net Profit statement for one business day (`query` holds startDate and endDate). */
export const offlineNetProfitSeedUrl = (query: URLSearchParams) => `/api/reports/net-profit-statement?${query}`;

/** The voucher history for one business day (`query` holds startDate and endDate). */
export const offlineVoucherHistorySeedUrl = (query: URLSearchParams) => `/api/offline-reports/voucher-history?${query}`;
