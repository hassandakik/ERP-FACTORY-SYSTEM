/**
 * Lazy page imports — all client-side code-split pages.
 * Centralised here so App.tsx stays focused on routing logic.
 * Each export is a React.lazy() component; import them where needed.
 */
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { importWithOpenTab } from "@/lib/openTabImport";
import { trackingHubTabImports } from "@/pages/hub/trackingHubTabImports";
import { stockHubTabImports } from "@/pages/stock-hub/stockHubTabImports";
import { salesToolsHubTabImports } from "@/pages/sales-tools-hub/salesToolsHubTabImports";
import { partiesHubTabImports } from "@/pages/parties-hub/partiesHubTabImports";
import { settingsSectionImports } from "@/pages/settings/settingsSectionImports";
import { payrollHubSectionImports } from "@/pages/factory/payroll-hub/payrollHubSectionImports";

// ── Core ERP pages ────────────────────────────────────────────────────────────
export const Dashboard = lazy(() => import("@/pages/dashboard/Dashboard"));
export const ContainersOTW = lazy(() => import("@/pages/git-containers/GITContainers"));
export const TrackingHub = lazy(
  importWithOpenTab(() => import("@/pages/hub/TrackingHub"), {
    keys: ["section", "tab"],
    imports: trackingHubTabImports,
    defaultTab: "containers-otw",
  })
);
export const ContainersPage = lazy(() => import("@/pages/containers-page/ContainersPage"));
export const InventoryHub = lazy(() => import("@/pages/InventoryHub"));
export const StockHub = lazy(
  importWithOpenTab(() => import("@/pages/StockHub"), {
    keys: ["tab"],
    imports: stockHubTabImports,
    defaultTab: "items",
  })
);
export const Accounts = lazy(() => import("@/pages/accounts/Accounts"));
export const AccountingToolbox = lazy(() => import("@/pages/AccountingToolbox"));
export const AccountingOpenItems = lazy(() => import("@/pages/accounting-open-items/AccountingOpenItems"));
export const CashBankReconciliation = lazy(() => import("@/pages/cash-bank-reconciliation/CashBankReconciliation"));
export const MonetaryFxAccounting = lazy(() => import("@/pages/monetary-fx/MonetaryFxAccounting"));
export const ErpInventoryAccounting = lazy(() => import("@/pages/erp-inventory-accounting/ErpInventoryAccounting"));
export const FactoryProductionAccounting = lazy(() => import("@/pages/factory-production/FactoryProductionAccounting"));
export const UnifiedRentalAccounting = lazy(() => import("@/pages/unified-rental/UnifiedRentalAccounting"));
export const GroupConsolidationAccounting = lazy(
  () => import("@/pages/group-consolidation/GroupConsolidationAccounting")
);
export const HistoricalAccounting = lazy(() => import("@/pages/historical/HistoricalAccounting"));
export const ProfessionalFinancialStatements = lazy(
  () => import("@/pages/professional-financial-statements/ProfessionalFinancialStatements")
);
export const FiscalCloseReview = lazy(() => import("@/pages/fiscal-close-review/FiscalCloseReview"));
export const UnifiedAccountingDashboard = lazy(
  () => import("@/pages/unified-accounting-dashboard/UnifiedAccountingDashboard")
);
export const UnifiedAccountingRollout = lazy(
  () => import("@/pages/unified-accounting-rollout/UnifiedAccountingRollout")
);
export const CostCenters = lazy(() => import("@/pages/cost-centers/CostCenters"));
export const HistoricalOpenings = lazy(() => import("@/pages/accounts/HistoricalOpenings"));
export const Agents = lazy(() => import("@/pages/agents/Agents"));
// Properties suppliers workspace (client/src/app/PropertiesRoutes.tsx); ERP loads the page through PartiesHub.
export const Suppliers = lazy(() => import("@/pages/suppliers/Suppliers"));
export const Vouchers = lazy(() => import("@/pages/Vouchers"));
export const Daybook = lazy(() => import("@/pages/daybook/Daybook"));
export const TransactionJournal = lazy(() => import("@/pages/transactionjournal/TransactionJournal"));
export const Analytics = lazy(() => import("@/pages/analytics/Analytics"));
export const AccountingCreate = lazy(() => import("@/pages/accountingcreate/AccountingCreate"));
export const POImport = lazy(() => import("@/pages/poimport/POImport"));
export const AiValidationPage = lazy(() => import("@/pages/ai-validation-page/AiValidationPage"));
export const AICommandCenter = lazy(() => import("@/pages/ai-command-center/AICommandCenter"));
export const ContainerDetailPage = lazy(() => import("@/pages/container-detail-page/ContainerDetailPage"));
export const LocationInventory = lazy(() => import("@/pages/LocationInventory"));
export const Settings = lazy(
  importWithOpenTab(() => import("@/pages/settings/Settings"), {
    keys: ["section"],
    imports: settingsSectionImports,
    defaultTab: "users-permissions",
  })
);
// Old /vouchers/:id/edit (and Factory/Properties) links redirect to the Daybook voucher editor. It only
// navigates away, so it ships with the routes instead of costing a download before the redirect can start.
export { default as LegacyVoucherEditRedirect } from "@/pages/daybook/LegacyVoucherEditRedirect";
export const Payroll = lazy(() => import("@/pages/payroll/Payroll"));
export const ImportStockItems = lazy(() => import("@/pages/ImportStockItems"));
export const StockItemDetail = lazy(() => import("@/pages/StockItemDetail"));
export const SalesReport = lazy(() => import("@/pages/sales-report/SalesReport"));
export const CompanyTransfer = lazy(() => import("@/pages/company-transfer/CompanyTransfer"));
export const SalesToolsHub = lazy(
  importWithOpenTab(() => import("@/pages/sales-tools-hub/SalesToolsHub"), {
    keys: ["tab"],
    imports: salesToolsHubTabImports,
  })
);
export const PartiesHub = lazy(
  importWithOpenTab(() => import("@/pages/parties-hub/PartiesHub"), {
    keys: ["tab"],
    imports: partiesHubTabImports,
    defaultTab: "suppliers",
  })
);
export const EditSupplier = lazy(() => import("@/pages/edit-supplier/EditSupplier"));
export const SupplierProformas = lazy(() => import("@/pages/supplier-proformas/SupplierProformas"));
export const SupplierProfitCheck = lazy(() => import("@/pages/supplierprofitcheck/SupplierProfitCheck"));
export const SupplierProfitReconciliation = lazy(
  () => import("@/pages/supplier-profit-reconciliation/SupplierProfitReconciliation")
);
export const ContainerVerification = lazy(() => import("@/pages/containerverification/ContainerVerification"));
export const BaleProducts = lazy(() => import("@/pages/baleproducts/BaleProducts"));
export const OrphanedRecords = lazy(() => import("@/pages/orphaned-records/OrphanedRecords"));
export const DeletedItems = lazy(() => import("@/pages/deleted-items/DeletedItems"));
export const ChatbotSettings = lazy(() => import("@/pages/chatbot-settings/ChatbotSettings"));
export const NotificationSettings = lazy(() => import("@/pages/notification-settings/NotificationSettings"));
export const AccountGroups = lazy(() => import("@/pages/account-groups/AccountGroups"));
export const PurchaseOrderEdit = lazy(() => import("@/pages/purchaseorderedit/PurchaseOrderEdit"));
export const OffloadDetail = lazy(() => import("@/pages/offload-detail/OffloadDetail"));
export const StockItemHistory = lazy(() => import("@/pages/stock-item-history/StockItemHistory"));
export const StockItemVouchers = lazy(() => import("@/pages/stock-item-vouchers/StockItemVouchers"));
export const LocationMonthlySummary = lazy(() => import("@/pages/location-monthly-summary/LocationMonthlySummary"));
export const LocationVouchers = lazy(() => import("@/pages/location-vouchers/LocationVouchers"));
export const OpeningStockSummary = lazy(() => import("@/pages/OpeningStockSummary"));
export const OpeningStockDetail = lazy(() => import("@/pages/opening-stock-detail/OpeningStockDetail"));
export const ClosingStockSummary = lazy(() => import("@/pages/ClosingStockSummary"));
export const ClosingStockDetail = lazy(() => import("@/pages/ClosingStockDetail"));
export const LedgerMonthlySummary = lazy(() => import("@/pages/ledger-monthly-summary/LedgerMonthlySummary"));
export const LedgerVouchers = lazy(() => import("@/pages/ledger-vouchers/LedgerVouchers"));
export const VoucherDetail = lazy(() => import("@/pages/voucher-detail/VoucherDetail"));
export const BarcodeLookup = lazy(() => import("@/pages/barcodelookup/BarcodeLookupPage"));
export const BarcodeManager = lazy(() => import("@/pages/barcode-manager/BarcodeManager"));
export const ImportCycleDiagnostics = lazy(() => import("@/pages/import-cycle-diagnostics/ImportCycleDiagnostics"));
export const InventoryRepair = lazy(() => import("@/pages/inventory-repair/InventoryRepair"));
export const BalanceRepair = lazy(() => import("@/pages/balance-repair/BalanceRepair"));
export const ConvergenceReconciliation = lazy(() => import("@/pages/ConvergenceReconciliation"));
export const NetProfitDetails = lazy(() => import("@/pages/netprofitdetails/NetProfitDetails"));
export const NetProfitReport = lazy(() => import("@/pages/net-profit-report/NetProfitReport"));
export const CompanyDataReset = lazy(() => import("@/pages/company-data-reset/CompanyDataReset"));
export const AccountMigration = lazy(() => import("@/pages/account-migration/AccountMigration"));
export const StockTransferOrder = lazy(() => import("@/pages/stock-transfer-order/StockTransferOrder"));
export const OptionalVouchers = lazy(() => import("@/pages/optional-vouchers/OptionalVouchers"));
export const SalesReportDetail = lazy(() => import("@/pages/salesreportdetail/SalesReportDetail"));
export const StockInSalesReport = lazy(() => import("@/pages/stock-in-sales-report/StockInSalesReport"));
export const StockSummaryReport = lazy(() => import("@/pages/stock-summary-profitability/StockSummaryReport"));
export const ItemMarketAnalysis = lazy(() => import("@/pages/item-market-analysis/ItemMarketAnalysis"));
export const SalesReportComparison = lazy(() => import("@/pages/sales-report-comparison/SalesReportComparison"));
export const ConflictCenter = lazy(() => import("@/pages/ConflictCenter"));
export const Chat = lazy(() => import("@/pages/chat/Chat"));
export const SpreadsheetEditor = lazy(() => import("@/pages/spreadsheet-editor/SpreadsheetEditor"));
export const LiveSheets = lazy(() => import("@/pages/live-sheets/LiveSheets"));
export const MySettings = lazy(() => import("@/pages/MySettings"));
export const IntercompanyLinks = lazy(() => import("@/pages/intercompany-links/IntercompanyLinks"));
export const IntercompanyRequests = lazy(() => import("@/pages/intercompany-requests/IntercompanyRequests"));

// ── POS pages ─────────────────────────────────────────────────────────────────
export const POS = lazy(() => import("@/pages/pos/POS"));
export const POSPage = lazy(() => import("@/pages/pos/POSPage"));
export const POSImport = lazy(() => import("@/pages/pos/POSImport"));
export const POSItemReplacement = lazy(() => import("@/pages/item-replacement/POSItemReplacement"));
export const POSDaybook = lazy(() => import("@/pages/pos/POSDaybook"));
export const POSCustomers = lazy(() => import("@/pages/pos/POSCustomers"));
export const POSPriceList = lazy(() => import("@/pages/pos/POSPriceList"));
export const PosTransferOrders = lazy(() => import("@/pages/pos/PosTransferOrders"));
export const POSContainerTracking = lazy(() => import("@/pages/pos/POSContainerTracking"));
export const POSContainerDetail = lazy(() => import("@/pages/pos/POSContainerDetail"));
export const RetailPOS = lazy(() => import("@/pages/pos/RetailPOS"));

// ── Factory pages ─────────────────────────────────────────────────────────────
export const FactoryAccounts = lazy(() => import("@/pages/factory/FactoryAccounts"));
export const FactoryVouchers = lazy(() => import("@/pages/factory/ref-stock-transfer/FactoryVouchers"));
export const FactoryDaybook = lazy(() => import("@/pages/factory/daybook/FactoryDaybook"));
export const FactoryLocationInventory = lazy(
  () => import("@/pages/factory/factorylocationinventory/FactoryLocationInventory")
);
export const ProductionRawStock = lazy(() => import("@/pages/factory/production-raw-stock/ProductionRawStock"));
export const RawStockRecalculate = lazy(() => import("@/pages/factory/production-raw-stock/RawStockRecalculate"));
export const FactoryOpeningBalanceEdit = lazy(
  () => import("@/pages/factory/opening-balance-edit/FactoryOpeningBalanceEdit")
);
export const BaleStockEntry = lazy(() => import("@/pages/factory/bale-stock-entry/BaleStockEntry"));
/** The old Bales History address opens the Bale Explorer on its first tab, History. */
export const BalesHistory = lazy(() => import("@/pages/factory/bales-hub/FactoryBalesHub"));
export const FactoryBaleProductHistory = lazy(() =>
  import("@/pages/factory/FactoryBaleProductHistory").then((m) => ({
    default: m.FactoryBaleProductHistory,
  }))
);
export const FactoryBaleProductMonthDetail = lazy(() =>
  import("@/pages/factory/FactoryBaleProductHistory").then((m) => ({
    default: m.FactoryBaleProductMonthDetail,
  }))
);
export const FactoryBaleProductAllMonths = lazy(() =>
  import("@/pages/factory/FactoryBaleProductHistory").then((m) => ({
    default: m.FactoryBaleProductAllMonths,
  }))
);
export const FactoryBalesHub = lazy(() => import("@/pages/factory/bales-hub/FactoryBalesHub"));
export const FactoryReprintLabels = lazy(() => import("@/pages/factory/reprint-labels/FactoryReprintLabels"));
export const FactoryRawMaterialsHub = lazy(() => import("@/pages/factory/FactoryRawMaterialsHub"));
export const FactoryLoadingsHub = lazy(() => import("@/pages/factory/FactoryLoadingsHub"));
export const FactoryPartiesHub = lazy(() => import("@/pages/factory/FactoryPartiesHub"));
export const FactoryContainerCreate = lazy(() => import("@/pages/factory/container-create/FactoryContainerCreate"));
export const FactoryContainersHub = lazy(() => import("@/pages/factory/FactoryContainersHub"));
export const FactoryStockItemDetail = lazy(() => import("@/pages/factory/stock-item-detail/FactoryStockItemDetail"));
export const FactoryStockBaleList = lazy(() => import("@/pages/factory/FactoryStockBaleList"));
export const FactoryNetPositionDetails = lazy(
  () => import("@/pages/factory/factorynetposition/FactoryNetPositionDetails")
);
export const FactoryFinancialSnapshot = lazy(
  () => import("@/pages/factory/factoryfinancialsnapshot/FactoryFinancialSnapshot")
);
export const DailyProductionReport = lazy(() => import("@/pages/factory/dailyproductionreport/DailyProductionReport"));
export const ProductionComparison = lazy(() => import("@/pages/factory/productioncomparison/ProductionComparison"));
export const FactoryImport = lazy(() => import("@/pages/factory/factoryimport/FactoryImport"));
export const FactoryBaleRelabeling = lazy(() => import("@/pages/factory/factorybalerelabeling/FactoryBaleRelabeling"));
export const MergeBaleProducts = lazy(() => import("@/pages/factory/merge-bale-products/MergeBaleProducts"));
export const FactoryCatalogTranslations = lazy(() => import("@/pages/factory/FactoryCatalogTranslations"));
export const BaleProductImages = lazy(() => import("@/pages/factory/BaleProductImages"));
export const CustomerLogosSettings = lazy(() => import("@/pages/factory/CustomerLogosSettings"));
export const LabelBannersSettings = lazy(() => import("@/pages/factory/label-banners-settings/LabelBannersSettings"));
export const WipersReEntry = lazy(() => import("@/pages/factory/wipersreentry/WipersReEntry"));
export const FactoryWorkersHub = lazy(() => import("@/pages/factory/workers-hub/FactoryWorkersHub"));
export const FactoryWorkerDetail = lazy(() => import("@/pages/factory/factoryworkerdetail/FactoryWorkerDetail"));
export const FactoryEmployeeDetail = lazy(() => import("@/pages/factory/employee-detail/FactoryEmployeeDetail"));
export const FactoryPayrollHub = lazy(
  importWithOpenTab(() => import("@/pages/factory/payroll-hub/FactoryPayrollHub"), {
    keys: ["section"],
    imports: payrollHubSectionImports,
  })
);
export const FactorySheetsAndSacks = lazy(() => import("@/pages/factory/factorysheetsandsacks/FactorySheetsAndSacks"));
export const FactoryBrokerVisualStatement = lazy(
  () => import("@/pages/factory/broker-visual-statement/FactoryBrokerVisualStatement")
);
export const FactoryCustomerStatement = lazy(
  () => import("@/pages/factory/factorycustomerstatement/FactoryCustomerStatement")
);
export const FactoryInvoicing = lazy(() => import("@/pages/factory/FactoryInvoicing"));
export const FactoryPOS = lazy(() => import("@/pages/factory/factorypos/FactoryPOS"));
export const FactoryInvoiceCreate = lazy(() => import("@/pages/factory/invoice-create/FactoryInvoiceCreate"));
export const FactoryDispatchLoadings = lazy(() => import("@/pages/factory/FactoryDispatchLoadings"));
export const FactoryDispatchBatchDetail = lazy(
  () => import("@/pages/factory/factorydispatchbatchdetail/FactoryDispatchBatchDetail")
);
export const FactoryDispatchBatchScan = lazy(
  () => import("@/pages/factory/dispatch-batch-scan/FactoryDispatchBatchScan")
);
export const FactoryBaleTracking = lazy(() => import("@/pages/factory/bale-tracking/FactoryBaleTracking"));
export const FactoryStockAllocationV5 = lazy(
  () => import("@/pages/factory/factorystockallocationv5/FactoryStockAllocationV5")
);
export const ProformaAddLine = lazy(() => import("@/pages/factory/proforma-add-line/ProformaAddLine"));
export const FactoryPriceList = lazy(() => import("@/pages/factory/price-list/FactoryPriceList"));
export const FactoryPendingInvoiceVerify = lazy(
  () => import("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerify")
);
export const FactoryContainerLoadingScan = lazy(
  () => import("@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan")
);
export const FactoryInvoiceLoadingScan = lazy(
  () => import("@/pages/factory/factoryinvoiceloadingscan/FactoryInvoiceLoadingScan")
);
export const FactoryTransporters = lazy(() => import("@/pages/factory/transporters/FactoryTransporters"));
export const FactoryDashboardIntel = lazy(() => import("@/pages/factory/dashboard/FactoryDashboard"));
export const FactoryKpis = lazy(() => import("@/pages/factory/kpis/FactoryKpis"));
export const FactoryAlerts = lazy(() => import("@/pages/factory/FactoryAlerts"));
export const FactorySupplierHub = lazy(() => import("@/pages/factory/supplier-hub/FactorySupplierHub"));
export const FactoryFinancialHub = lazy(() => import("@/pages/factory/FactoryFinancialHub"));
export const FactoryProductionIntelHub = lazy(
  () => import("@/pages/factory/production-intel-hub/FactoryProductionIntelHub")
);
export const FactoryIntelligenceFeature = lazy(() => import("@/pages/factory/owner-intelligence/FeaturePages"));
export const FactoryIntelligenceSettings = lazy(
  () => import("@/pages/factory/owner-intelligence/settings/IntelligenceSettings")
);
export const FactoryIntelSettings = lazy(() => import("@/pages/factory/factorysettings/FactorySettings"));
export const FactoryMhdViewManagerPage = lazy(() => import("@/pages/factory/FactoryMhdViewManagerPage"));
export const FactoryRentalWarehouses = lazy(() => import("@/pages/factory/rental/FactoryRentalWarehouses"));
export const FactoryRentalShops = lazy(() => import("@/pages/factory/rental/FactoryRentalShops"));
export const FactoryRentalPayments = lazy(() => import("@/pages/factory/rental/FactoryRentalPayments"));
export const FactoryContacts = lazy(() => import("@/pages/factory/contacts/FactoryContacts"));

// ── Properties pages ──────────────────────────────────────────────────────────
export const PropertiesDashboard = lazy(() => import("@/pages/properties/PropertiesDashboard"));
export const PropertiesAccounts = lazy(() => import("@/pages/properties/PropertiesAccounts"));
export const PropertiesVouchers = lazy(() => import("@/pages/properties/PropertiesVouchers"));
export const PropertiesVoucherDetail = lazy(() => import("@/pages/properties/PropertiesVoucherDetail"));
export const PropertiesCreate = lazy(() => import("@/pages/properties/PropertiesCreate"));
export const PropertiesAnalytics = lazy(() => import("@/pages/properties/PropertiesAnalytics"));
export const PropertiesDaybook = lazy(() => import("@/pages/properties/PropertiesDaybook"));
export const PropertiesLedgerMonthly = lazy(() => import("@/pages/properties/PropertiesLedgerMonthly"));
export const PropertiesLedgerVouchers = lazy(() => import("@/pages/properties/PropertiesLedgerVouchers"));
export const PropertiesSettings = lazy(() => import("@/pages/properties/PropertiesSettings"));

// ── ERP rental pages ──────────────────────────────────────────────────────────
export const ErpRentalWarehouses = lazy(() => import("@/pages/erp/ErpRentalWarehouses"));
export const ErpRentalShops = lazy(() => import("@/pages/erp/ErpRentalShops"));
export const ErpRentalPayments = lazy(() => import("@/pages/erp/ErpRentalPayments"));

// ── Supplier Partner pages ────────────────────────────────────────────────────
export const SpSetup = lazy(() => import("@/pages/sp/SpSetup"));
export const SpReports = lazy(() => import("@/pages/sp/SpReports"));
