/**
 * API URLs used by the browser offline mode: reviewed preparation reads, their
 * atomic offline-report sources, sanitizer paths and queued write targets.
 *
 * Each URL is written once, here. Offline cache keys, vault scopes and page
 * contexts are derived from these strings, so a builder must return exactly the
 * URL the live screen requests; never reorder or re-encode a query here.
 * Paths that already exist in the shared registry are taken from `API`.
 */
import { API } from "./endpoints";
import { erpEndpoints } from "./erpEndpoints";

type Query = URLSearchParams | string;
const withQuery = (path: `/api/${string}`, query: Query): string => `${path}?${query}`;

/** The prefix every API URL starts with; used to reject non-API inputs. */
export const API_PATH_PREFIX = "/api/";

export const OFFLINE_API = {
  identity: {
    me: API.auth.me.path,
    sessionCompany: "/api/auth/session-company",
    userCompanies: "/api/user/companies",
  },
  auth: {
    login: "/api/auth/login",
    twoFactorEnrollStart: API.auth.twoFactorEnrollStart.path,
    twoFactorEnrollConfirm: API.auth.twoFactorEnrollConfirm.path,
    twoFactorVerify: API.auth.twoFactorVerify.path,
    logout: "/api/auth/logout",
    csrfToken: "/api/csrf-token",
  },
  myErpPages: "/api/my-erp-pages",
  phonePreviewVersion: "/api/phone-preview/version",
  inventory: API.inventory.root.path,
  inventoryQuickAdjust: "/api/inventory/quick-adjust",
  inventoryPage: (query: Query) => withQuery(API.inventory.root.path, query),
  inventoryPagesSource: (query: Query) => withQuery("/api/offline-reports/inventory-pages", query),
  containers: API.containers.list.path,
  activeContainers: API.containers.active.path,
  containerOffload: (target: string | number) => `/api/containers/${target}/offload` as const,
  stockItemsLight: API.stockItems.light.path,
  stockItemsPage: (query: Query) => withQuery(API.stockItems.list.path, query),
  stockGroups: API.stockGroups.list.path,
  customers: API.customers.list.path,
  suppliers: API.suppliers.list.path,
  ledgerAccounts: API.ledgerAccounts.list.path,
  locations: API.locations.list.path,
  daybook: API.daybook.root.path,
  daybookPage: (query: Query) => withQuery(API.daybook.root.path, query),
  vouchers: API.vouchers.root.path,
  vouchersPage: (query: Query) => withQuery(API.vouchers.root.path, query),
  voucherWithEntries: "/api/vouchers/with-entries",
  paymentReceipt: "/api/vouchers/payment-receipt",
  journal: "/api/vouchers/journal",
  netProfitStockAdjusted: "/api/stats/net-profit?stockAdjustments=1",
  netProfitStockReconciled: "/api/stats/net-profit?stockAdjustments=1&reconcile=1",
  netProfitStatement: "/api/reports/net-profit-statement",
  netProfitStatementPage: (query: Query) => withQuery("/api/reports/net-profit-statement", query),
  netProfitStatementRange: (startDate: string, endDate: string) =>
    withQuery("/api/reports/net-profit-statement", `startDate=${startDate}&endDate=${endDate}`),
  salesComparison: "/api/dashboard/sales-report-comparison",
  salesComparisonPage: (query: Query) => withQuery("/api/dashboard/sales-report-comparison", query),
  supplierProfit: "/api/supplier-profit-reconciliation/report",
  supplierProfitPage: (query: Query) => withQuery("/api/supplier-profit-reconciliation/report", query),
  salesSummary: API.salesReport.summary.path,
  stockTransfers: "/api/stock-transfers/list",
  stockTransfersPage: (query: Query) => withQuery("/api/stock-transfers/list", query),
  stockInSales: "/api/reports/stock-in-sales",
  stockInSalesPage: (query: Query) => withQuery("/api/reports/stock-in-sales", query),
  salesDetail: "/api/reports/stock-in-sales/detail",
  salesDetailPage: (query: Query) => withQuery("/api/reports/stock-in-sales/detail", query),
  itemMarket: "/api/reports/item-market-analysis",
  itemMarketPage: (query: Query) => withQuery("/api/reports/item-market-analysis", query),
  stockQueryPage: (query: Query) => withQuery("/api/stock-query/directory", query),
  offloadSearch: "/api/offload-item-search",
  offloadSearchPage: (query: Query) => withQuery("/api/offload-item-search", query),
  openingStockSummary: "/api/reports/opening-stock-summary",
  openingStockItems: (groupId: string | number) => `/api/reports/opening-stock-summary/${groupId}/items` as const,
  locationStockMovementsPage: (path: string, query: Query) => `/api/locations/${path}?${query}` as const,
  ledgerMonthlyPage: (accountId: string | number, query: Query) =>
    withQuery(`${API.reports.ledgerMonthlySummary.path}/${accountId}`, query),
  ledgerPeriodPage: (path: string, query: Query) => withQuery(`${API.reports.ledgerVouchers.path}/${path}`, query),
  /** Atomic offline-report sources: one complete, company-scoped capture per screen. */
  reports: {
    accountBalances: "/api/offline-reports/account-balances",
    customerBalances: "/api/offline-reports/customer-balances",
    supplierBalances: "/api/offline-reports/supplier-balances",
    voucherHistory: "/api/offline-reports/voucher-history",
    voucherHistoryPage: (query: Query) => withQuery("/api/offline-reports/voucher-history", query),
    netPositionSummary: "/api/offline-reports/net-position-summary",
    netPositionSummaryPage: (query: Query) => withQuery("/api/offline-reports/net-position-summary", query),
    combinedInventory: "/api/offline-reports/combined-inventory",
    salesSummary: "/api/offline-reports/sales-summary",
    salesSummaryPage: (query: Query) => withQuery("/api/offline-reports/sales-summary", query),
    stockQueryPage: (query: Query) => withQuery("/api/offline-reports/stock-query-page", query),
    offloadSearch: (query: Query) => withQuery("/api/offline-reports/offload-search", query),
    locationStockMovements: (path: string) => `/api/offline-reports/location-stock-movements/${path}` as const,
    ledgerMonthly: (accountId: string | number, query: Query) =>
      withQuery(`/api/offline-reports/ledger-monthly-summary/${accountId}`, query),
    ledgerPeriod: (path: string, query: Query) =>
      withQuery(`/api/offline-reports/ledger-period-summary/${path}`, query),
    posDaybook: (query: Query) => withQuery("/api/offline-reports/pos-daybook", query),
    /** The query is optional: an empty selection captures every location. */
    openingStock: (query: URLSearchParams) =>
      `/api/offline-reports/opening-stock${query.size ? `?${query}` : ""}` as const,
  },
  pos: {
    drafts: API.pos.drafts.path,
    customers: API.pos.customers.path,
    priceList: "/api/pos/price-list",
    priceListForLocation: (locationId: string | number) => `/api/pos/price-list?locationId=${locationId}` as const,
    containersOtw: "/api/pos/containers-otw",
    sales: "/api/pos/sales",
  },
  factory: {
    containers: API.factory.containers.path,
    suppliers: API.factory.suppliers.path,
    suppliersWithBalances: "/api/factory/suppliers/with-balances",
    baleProducts: API.factory.baleProducts.path,
    categories: API.factory.categories.path,
    rawStock: API.factory.rawStock.path,
    daybook: API.factory.daybook.path,
    productionSummary: "/api/factory/production-summary",
    monthlyProductionMatrix: API.factory.monthlyProductionMatrix.path,
    netPosition: "/api/factory/net-position",
    customerOrders: API.factory.customerOrders.path,
    customers: API.factory.customers.path,
    stockEntry: "/api/factory/stock-entry",
    pressing: "/api/factory/pressing",
  },
  retail: {
    brands: erpEndpoints.brands,
    styles: "/api/retail/styles",
    productsPage: "/api/retail/products-page",
    products: "/api/retail/products",
  },
  properties: {
    rentalUnits: "/api/properties/rental/units",
    rentalPayments: API.properties.rentalPayments.path,
    scheduledRentalPayments: "/api/properties/rental/payments/scheduled",
  },
  poImport: "/api/po-import/import",
  files: "/api/files",
  /** Durable offline queue write targets. */
  queue: {
    factoryScan: "/api/offline/queue/factory-scan",
    propertiesRentReceipt: "/api/offline/queue/properties-rent-receipt",
    containerOffload: "/api/offline/queue/container-offload",
  },
} as const;
