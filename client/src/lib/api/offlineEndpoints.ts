/**
 * API paths used by browser offline mode: the identity reads a saved workspace
 * is bound to, the reviewed report and directory reads it prepares and
 * replays, and the writes it may queue. Each is written once here (or taken
 * from the registry in ./endpoints) so the offline preparation, the saved-read
 * parsers and the sanitizers all match the same text.
 *
 * Paths are plain strings with no query unless the read is reviewed with that
 * exact query; callers append `?${query}` or a path suffix themselves.
 */
import { API } from "./endpoints";

/** The prefix every API path starts with. */
export const API_PATH_PREFIX = "/api/";

export const offlineApi = {
  // Identity and session reads a saved workspace is bound to.
  authMe: API.auth.me.path,
  authLogin: "/api/auth/login",
  authLogout: "/api/auth/logout",
  csrfToken: "/api/csrf-token",
  sessionCompany: "/api/auth/session-company",
  userCompanies: "/api/user/companies",
  companySettings: API.companySettings.current.path,
  myErpPages: "/api/my-erp-pages",
  phonePreviewVersion: "/api/phone-preview/version",

  // Writes the browser may queue while offline.
  queueContainerOffload: "/api/offline/queue/container-offload",
  queueFactoryScan: "/api/offline/queue/factory-scan",
  queuePropertiesRentReceipt: "/api/offline/queue/properties-rent-receipt",
  voucherPaymentReceipt: "/api/vouchers/payment-receipt",
  voucherJournal: "/api/vouchers/journal",
  voucherWithEntries: "/api/vouchers/with-entries",
  inventoryQuickAdjust: "/api/inventory/quick-adjust",
  posSales: "/api/pos/sales",
  factoryStockEntry: "/api/factory/stock-entry",
  poImportImport: "/api/po-import/import",
  /** Prefixes of writes that are never queued. */
  factoryPressingPrefix: "/api/factory/pressing",
  filesPrefix: "/api/files",

  // Directory and list reads.
  inventory: API.inventory.root.path,
  containers: API.containers.list.path,
  containersActive: API.containers.active.path,
  locations: API.locations.list.path,
  ledgerAccounts: API.ledgerAccounts.list.path,
  suppliers: API.suppliers.list.path,
  customers: API.customers.list.path,
  daybook: API.daybook.root.path,
  vouchers: API.vouchers.root.path,
  stockItems: API.stockItems.list.path,
  posCustomers: API.pos.customers.path,
  posPriceList: "/api/pos/price-list",
  stockTransferList: "/api/stock-transfers/list",
  stockQueryDirectory: "/api/stock-query/directory",
  offloadItemSearch: "/api/offload-item-search",

  // Report reads.
  salesSummary: API.salesReport.summary.path,
  salesComparison: "/api/dashboard/sales-report-comparison",
  netProfitStatement: "/api/reports/net-profit-statement",
  supplierProfitReport: "/api/supplier-profit-reconciliation/report",
  itemMarketAnalysis: "/api/reports/item-market-analysis",
  stockInSales: "/api/reports/stock-in-sales",
  stockInSalesDetail: "/api/reports/stock-in-sales/detail",
  openingStockSummary: "/api/reports/opening-stock-summary",
  ledgerMonthlySummary: API.reports.ledgerMonthlySummary.path,
  ledgerVouchers: API.reports.ledgerVouchers.path,

  // Offline-only report reads (server/routes/offline reports).
  offlineAccountBalances: "/api/offline-reports/account-balances",
  offlineCustomerBalances: "/api/offline-reports/customer-balances",
  offlineSupplierBalances: "/api/offline-reports/supplier-balances",
  offlineVoucherHistory: "/api/offline-reports/voucher-history",
  offlineCombinedInventory: "/api/offline-reports/combined-inventory",
  offlineNetPositionSummary: "/api/offline-reports/net-position-summary",
  offlineSalesSummary: "/api/offline-reports/sales-summary",
  offlineStockQueryPage: "/api/offline-reports/stock-query-page",
  offlineOffloadSearch: "/api/offline-reports/offload-search",
  offlineLocationStockMovements: "/api/offline-reports/location-stock-movements",
  offlineLedgerMonthlySummary: "/api/offline-reports/ledger-monthly-summary",
  offlineLedgerPeriodSummary: "/api/offline-reports/ledger-period-summary",
  offlinePosDaybook: "/api/offline-reports/pos-daybook",
  offlineOpeningStock: "/api/offline-reports/opening-stock",
  offlineInventoryPages: "/api/offline-reports/inventory-pages",
} as const;
