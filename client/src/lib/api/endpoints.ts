/**
 * The client's API endpoint registry: each URL the client calls is written once
 * here, with the response type it carries. Pages use `API.<group>.<name>.path`
 * as the request URL and as the React Query key, so a key is byte-identical to
 * the URL the default query function fetches and to the prefixes that
 * invalidations match.
 *
 * Response types come from the shared contracts: `shared/apiTypes.ts` for
 * hand-written payloads and `Serialized<Row>` over `@shared/schema` rows for
 * routes that return table rows. `ApiListRow` marks lists that are not yet
 * typed more precisely; `unknown` marks a path used only as a key prefix or for
 * writes.
 *
 * This module has type-only imports, so it never adds a module to the bundle
 * and can be imported from anywhere without an import cycle.
 * `npm run audit:client-api-urls` counts the `/api/` strings still written
 * outside client/src/lib/api; that count may only fall.
 */
import { PRINT_SETTINGS_AUTHORIZATION_PATH } from "@shared/printSettingsAuthorization";
import type { ApiListRow, AuthMe, FactoryMyAccess, Serialized } from "@shared/apiTypes";
import type { Company, Location } from "@shared/schema";

/** A GET-able API path and the JSON its response carries. */
export interface ApiEndpoint<TPath extends string = string, TResponse = unknown> {
  readonly path: TPath;
  /** Type-level only: never set at runtime. */
  readonly response?: TResponse;
}

/** The response type an endpoint declares. */
export type ApiResponse<TEndpoint> = TEndpoint extends ApiEndpoint<string, infer TResponse> ? TResponse : never;

/** A table row as JSON, plus the fields a route adds to it. */
export type ApiRow<TRow> = Serialized<TRow> & { [field: string]: unknown };

const endpoint =
  <TResponse>() =>
  <TPath extends `/api/${string}`>(path: TPath): ApiEndpoint<TPath, TResponse> => ({ path });

/** List endpoints not yet typed beyond the shared list-row contract. */
const list = endpoint<ApiListRow[]>();
/** Paths used as a key prefix or a write target; their GET shape varies by query. */
const resource = endpoint<unknown>();

/** The prefix every API URL starts with; used to reject non-API inputs. */
export const API_PATH_PREFIX = "/api/";

export const API = {
  auth: {
    me: endpoint<AuthMe>()("/api/auth/me"),
    sessionCompany: resource("/api/auth/session-company"),
    twoFactorEnrollStart: resource("/api/auth/2fa/enroll/start"),
    twoFactorEnrollConfirm: resource("/api/auth/2fa/enroll/confirm"),
    twoFactorVerify: resource("/api/auth/2fa/verify"),
    /** GET this account's authenticator status; DELETE removes it. */
    twoFactor: resource("/api/auth/2fa"),
    twoFactorStatus: resource("/api/auth/2fa/status"),
    twoFactorSetupStart: resource("/api/auth/2fa/setup/start"),
    twoFactorSetupConfirm: resource("/api/auth/2fa/setup/confirm"),
    twoFactorRecoveryCodes: resource("/api/auth/2fa/recovery-codes"),
    /** `${path}/:userId/two-factor`: an admin removes another user's authenticator. */
    adminUsers: resource("/api/admin/users"),
  },
  user: {
    featureOverrides: resource("/api/user-feature-overrides"),
    rolePermissions: resource("/api/settings/role-permissions"),
    companies: resource("/api/user/companies"),
    /** Every login, without its access in any company. */
    logins: resource("/api/users"),
    /** The session company's users with their role, app access, pages and hidden fields. */
    companyUsers: resource("/api/factory/users"),
    locationsBulk: resource("/api/user-locations/bulk"),
    myErpPages: resource("/api/my-erp-pages"),
  },
  accounts: {
    all: list("/api/accounts/all"),
    /** Ledger account balances (query-key prefix). */
    ledger: resource("/api/accounts/ledger"),
  },
  bankAccounts: {
    list: list("/api/bank-accounts"),
  },
  companies: {
    list: endpoint<ApiRow<Company>[]>()("/api/companies"),
  },
  companySettings: {
    current: resource("/api/company-settings"),
  },
  containers: {
    list: list("/api/containers"),
    active: resource("/api/containers/active"),
    otwItems: resource("/api/containers/otw-items"),
  },
  containerSales: {
    root: resource("/api/container-sales"),
  },
  creditNotes: {
    root: resource("/api/credit-notes"),
  },
  customers: {
    list: list("/api/customers"),
  },
  daybook: {
    root: resource("/api/daybook"),
  },
  dashboard: {
    salesReportComparison: resource("/api/dashboard/sales-report-comparison"),
  },
  deletedItems: {
    root: resource("/api/deleted-items"),
  },
  globalTransactions: {
    root: resource("/api/global/transactions"),
  },
  retailReporting: {
    stock: resource("/api/retail/reporting/stock"),
    variantSales: resource("/api/retail/reporting/variant-sales"),
  },
  retailOnlineOrders: {
    root: resource("/api/retail/online-orders"),
  },
  /** Retail read families an online-order decision or fulfilment can change; invalidation prefixes only. */
  retailReadFamilies: {
    retail: resource("/api/retail/"),
    posRetail: resource("/api/pos/retail/"),
  },
  posRetail: {
    cartPreview: resource("/api/pos/retail/cart-preview"),
    paymentAccounts: resource("/api/pos/retail/payment-accounts"),
    sales: resource("/api/pos/retail/sales"),
  },
  retailCatalog: {
    /** Issues the signed read-only catalog link token for the company in X-Share-Catalog. */
    shareLink: resource("/api/retail/products?shareCatalog=1"),
  },
  debug: {
    importCycle: resource("/api/debug/import-cycle"),
  },
  employees: {
    list: list("/api/employees"),
  },
  inventory: {
    root: resource("/api/inventory"),
    byLocation: resource("/api/inventory-by-location"),
  },
  fiscalPeriod: {
    closures: resource("/api/fiscal-period/closures"),
    /** The management lock history (no fiscal closing journal). */
    managementClosures: resource("/api/fiscal-period/closures?management=1"),
    close: resource("/api/fiscal-period/close"),
  },
  intercompanyRequests: {
    root: resource("/api/intercompany-requests"),
    pendingCount: resource("/api/intercompany-requests/pending-count"),
  },
  intercompanyContainerTrading: {
    lifecycle: resource("/api/intercompany-container-trading/lifecycle"),
  },
  ledgerAccounts: {
    list: list("/api/ledger-accounts"),
    picker: list("/api/ledger-accounts?profile=picker"),
    pickerWithHidden: list("/api/ledger-accounts?includeHidden=true&profile=picker"),
  },
  locations: {
    summary: resource("/api/location-summary"),
    /** Locations of the session company, each with its WhatsApp schedule settings. */
    list: endpoint<ApiRow<Location>[]>()("/api/locations"),
    /** The POS user's assigned shops. */
    mine: endpoint<ApiRow<Location>[]>()("/api/my-locations"),
  },
  notifications: {
    root: resource("/api/notifications"),
    unreadCount: resource("/api/notifications/unread-count"),
  },
  offloads: {
    root: resource("/api/offloads"),
    itemSearch: resource("/api/offload-item-search"),
  },
  /** Browser offline queue replay targets. */
  offlineQueue: {
    containerOffload: resource("/api/offline/queue/container-offload"),
    propertiesRentReceipt: resource("/api/offline/queue/properties-rent-receipt"),
  },
  /** Complete, single-capture reads saved for the disconnected workspace. */
  offlineReports: {
    accountBalances: resource("/api/offline-reports/account-balances"),
    combinedInventory: resource("/api/offline-reports/combined-inventory"),
    customerBalances: resource("/api/offline-reports/customer-balances"),
    netPositionSummary: resource("/api/offline-reports/net-position-summary"),
    salesSummary: resource("/api/offline-reports/sales-summary"),
    supplierBalances: resource("/api/offline-reports/supplier-balances"),
    voucherHistory: resource("/api/offline-reports/voucher-history"),
  },
  erpRental: resource("/api/erp/rental"),
  properties: {
    /** Properties rental API base; also the apiBase that marks the Properties workspace. */
    rental: resource("/api/properties/rental"),
    rentalPayments: resource("/api/properties/rental/payments"),
    rentalBalanceSummary: resource("/api/properties/rental/payments?view=warehouse-balance-summary"),
  },
  globalLedger: {
    /** Prefix of the per-company account catalog and statement reads. */
    root: resource("/api/global-ledger"),
    companies: resource("/api/global-ledger/companies"),
    pins: resource("/api/global-ledger/pins"),
    groups: resource("/api/global-ledger/groups"),
  },
  userPresence: {
    globalSummary: resource("/api/user-presence?view=global-summary"),
  },
  pendingBarcodes: {
    root: resource("/api/pending-barcodes"),
  },
  payroll: {
    runs: resource("/api/payroll/runs"),
  },
  pos: {
    customers: list("/api/pos/customers"),
    drafts: resource("/api/pos/drafts"),
    lastSoldPrices: resource("/api/pos/last-sold-prices"),
    currentShift: resource("/api/pos/shifts/current"),
    priceList: resource("/api/pos/price-list"),
  },
  poImport: {
    parse: resource("/api/po-import/parse"),
    validate: resource("/api/po-import/validate"),
    import: resource("/api/po-import/import"),
  },
  purchaseOrders: {
    parentFreightAccounts: resource("/api/purchase-orders/parent-freight-accounts"),
  },
  sp: {
    /** Supplier Partner containers; one container is `${path}/:id`. */
    containers: resource("/api/sp/containers"),
    payableReport: resource("/api/sp/report/payable"),
    /** Supplier Partner offloads; one offload's reversal is `${path}/:id/reverse`. */
    offloads: resource("/api/sp/offloads"),
    goldenCoastFreshStartImport: resource("/api/sp/golden-coast/phase8/containers/import-excel"),
    stock: resource("/api/sp/stock"),
    profitReport: resource("/api/sp/report/profit"),
    goldenCoastPosReadiness: resource("/api/sp/golden-coast/phase6/pos-sale/readiness"),
    goldenCoastCashTransferReadiness: resource("/api/sp/golden-coast/phase7/sales-cash-transfer/readiness"),
  },
  stats: {
    netProfit: resource("/api/stats/net-profit"),
  },
  stockGroupArchives: {
    root: resource("/api/stock-group-archives"),
  },
  stockGroups: {
    list: list("/api/stock-groups"),
  },
  stockItems: {
    gradeCategoryTemplate: resource("/api/stock-items/export-grade-category-template"),
    list: list("/api/stock-items"),
    light: list("/api/stock-items/light"),
  },
  stockTransferOrder: {
    root: resource("/api/stock-transfer-orders"),
    /** Base of the WhatsApp approval delivery review reads and reconcile writes. */
    waApproval: resource("/api/stock-transfer-order/wa-approval"),
  },
  stockQuery: {
    directory: resource("/api/stock-query/directory"),
  },
  stockTransfers: {
    importMultiSource: resource("/api/stock-transfer-import/import-multi-source"),
    root: resource("/api/stock-transfers"),
    list: resource("/api/stock-transfers/list"),
  },
  supplierProfitReconciliation: {
    report: resource("/api/supplier-profit-reconciliation/report"),
  },
  suppliers: {
    list: list("/api/suppliers"),
    /** Suppliers of the company, falling back to the parent company's for PO import. */
    withParentFallback: list("/api/suppliers?allowParentFallback=true"),
    returnHistory: resource("/api/erp/supplier-returns/history"),
    /** Every supplier with its containers and balance. */
    stats: list("/api/suppliers/stats"),
  },
  vouchers: {
    root: resource("/api/vouchers"),
  },
  reports: {
    ledgerMonthlySummary: resource("/api/reports/ledger-monthly-summary"),
    ledgerVouchers: resource("/api/reports/ledger-vouchers"),
    itemMarketAnalysis: resource("/api/reports/item-market-analysis"),
    netProfitStatement: resource("/api/reports/net-profit-statement"),
    openingStockSummary: resource("/api/reports/opening-stock-summary"),
    stockInSales: resource("/api/reports/stock-in-sales"),
    stockInSalesDetail: resource("/api/reports/stock-in-sales/detail"),
    stockSummaryProfitability: resource("/api/reports/stock-summary-profitability"),
    stockSummaryProfitabilityDetail: resource("/api/reports/stock-summary-profitability/detail"),
    stockSummaryProfitabilityOptions: resource("/api/reports/stock-summary-profitability/options"),
    netProfitIndirectExpenses: resource("/api/reports/net-profit-statement/indirect-expenses"),
  },
  /** Read families a cost revaluation can change; invalidation prefixes only. */
  revaluedReadFamilies: {
    reports: resource("/api/reports"),
    stats: resource("/api/stats"),
    stock: resource("/api/stock"),
    sales: resource("/api/sales"),
    dashboard: resource("/api/dashboard"),
    accounts: resource("/api/accounts"),
  },
  salesReport: {
    summary: resource("/api/sales-report/summary"),
  },
  factory: {
    printSettingsAuthorize: endpoint<{ authorized: boolean }>()(PRINT_SETTINGS_AUTHORIZATION_PATH),
    staffTracking: resource("/api/factory/staff-tracking"),
    staffTrackingBulk: resource("/api/factory/staff-tracking/bulk"),
    dailyBaleScans: resource("/api/factory/daily-bale-scans"),
    advanceCashAdjustment: resource("/api/factory/advances/cash-adjustment"),
    advanceRepayments: resource("/api/factory/advance-repayments"),
    attendance: resource("/api/factory/attendance"),
    baleProducts: list("/api/factory/bale-products"),
    bales: resource("/api/factory/bales"),
    categories: list("/api/factory/categories"),
    containers: resource("/api/factory/containers"),
    contacts: resource("/api/factory/contacts"),
    customerOrders: resource("/api/factory/customer-orders"),
    customerProformaLines: resource("/api/factory/customer-proforma-lines"),
    customerProformas: resource("/api/factory/customer-proformas"),
    customers: list("/api/factory/customers"),
    daybook: resource("/api/factory/daybook"),
    employeeAttendance: resource("/api/factory/employee-attendance"),
    employees: list("/api/factory/employees"),
    fxAgentWallets: resource("/api/factory/fx-agent-wallets"),
    fxRates: resource("/api/factory/fx-rates"),
    mixBatches: resource("/api/factory/mix-batches"),
    monthlyProductionMatrix: resource("/api/factory/monthly-production-matrix"),
    monthlyProductionMatrixBales: resource("/api/factory/monthly-production-matrix/bales"),
    myAccess: endpoint<FactoryMyAccess>()("/api/factory/my-access"),
    intelligenceSuite: resource("/api/factory/intelligence-suite"),
    payrolls: resource("/api/factory/payrolls"),
    posSales: resource("/api/factory/pos/sales"),
    productionTargetBonusCategoryRates: resource("/api/factory/production-target-bonuses/category-rates"),
    productionTargetBonusCategoryPreview: resource("/api/factory/production-target-bonuses/category-preview"),
    productionTargetBonusCheckout: resource("/api/factory/production-target-bonuses/checkout"),
    pressingReport: resource("/api/factory/pressing-machines/report"),
    rawStock: resource("/api/factory/raw-stock"),
    sendMixBatchImageWhatsapp: resource("/api/factory/send-mix-batch-image-whatsapp"),
    settings: resource("/api/factory/settings"),
    sheetsSacksLog: resource("/api/factory/sheets-sacks/log"),
    suppliers: list("/api/factory/suppliers"),
    suppliersWithBalances: list("/api/factory/suppliers/with-balances"),
    workerDeductions: resource("/api/factory/worker-deductions"),
    workers: list("/api/factory/workers"),
  },
} as const;
