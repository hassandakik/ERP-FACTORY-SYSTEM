/**
 * Lazy page imports — all client-side code-split pages.
 * Centralised here so App.tsx stays focused on routing logic.
 * Each export is a React.lazy() component; import them where needed.
 */
import { lazyRetry as lazy } from "@/lib/lazyRetry";

// ── Core ERP pages ────────────────────────────────────────────────────────────
export const Dashboard = lazy(() => import("@/pages/Dashboard"));
export const ContainersOTW = lazy(() => import("@/pages/GITContainers"));
export const GITMockup = lazy(() => import("@/pages/GITMockup"));
export const TrackingHub = lazy(() => import("@/pages/TrackingHub"));
export const ContainersPage = lazy(() => import("@/pages/ContainersPage"));
export const InventoryHub = lazy(() => import("@/pages/InventoryHub"));
export const StockHub = lazy(() => import("@/pages/StockHub"));
export const Accounts = lazy(() => import("@/pages/Accounts"));
export const AccountingToolbox = lazy(() => import("@/pages/AccountingToolbox"));
export const AccountingOpenItems = lazy(() => import("@/pages/AccountingOpenItems"));
export const CashBankReconciliation = lazy(() => import("@/pages/CashBankReconciliation"));
export const MonetaryFxAccounting = lazy(() => import("@/pages/MonetaryFxAccounting"));
export const ErpInventoryAccounting = lazy(() => import("@/pages/ErpInventoryAccounting"));
export const FactoryProductionAccounting = lazy(() => import("@/pages/FactoryProductionAccounting"));
export const UnifiedRentalAccounting = lazy(() => import("@/pages/UnifiedRentalAccounting"));
export const GroupConsolidationAccounting = lazy(() => import("@/pages/GroupConsolidationAccounting"));
export const HistoricalAccounting = lazy(() => import("@/pages/HistoricalAccounting"));
export const ProfessionalFinancialStatements = lazy(() => import("@/pages/ProfessionalFinancialStatements"));
export const FiscalCloseReview = lazy(() => import("@/pages/FiscalCloseReview"));
export const UnifiedAccountingDashboard = lazy(() => import("@/pages/UnifiedAccountingDashboard"));
export const UnifiedAccountingRollout = lazy(() => import("@/pages/UnifiedAccountingRollout"));
export const CostCenters = lazy(() => import("@/pages/CostCenters"));
export const HistoricalOpenings = lazy(() => import("@/pages/accounts/HistoricalOpenings"));
export const Agents = lazy(() => import("@/pages/Agents"));
// Properties suppliers workspace (client/src/app/PropertiesRoutes.tsx); ERP loads the page through PartiesHub.
export const Suppliers = lazy(() => import("@/pages/Suppliers"));
export const Vouchers = lazy(() => import("@/pages/Vouchers"));
export const Daybook = lazy(() => import("@/pages/Daybook"));
export const TransactionJournal = lazy(() => import("@/pages/TransactionJournal"));
export const Analytics = lazy(() => import("@/pages/Analytics"));
export const AccountingCreate = lazy(() => import("@/pages/AccountingCreate"));
export const POImport = lazy(() => import("@/pages/POImport"));
export const AiValidationPage = lazy(() => import("@/pages/AiValidationPage"));
export const AICommandCenter = lazy(() => import("@/pages/AICommandCenter"));
export const ContainerDetailPage = lazy(() => import("@/pages/ContainerDetailPage"));
export const LocationInventory = lazy(() => import("@/pages/LocationInventory"));
export const Settings = lazy(() => import("@/pages/Settings"));
// Old /vouchers/:id/edit (and Factory/Properties) links redirect to the Daybook voucher editor.
export const LegacyVoucherEditRedirect = lazy(() => import("@/pages/daybook/LegacyVoucherEditRedirect"));
export const Payroll = lazy(() => import("@/pages/Payroll"));
export const ImportStockItems = lazy(() => import("@/pages/ImportStockItems"));
export const StockItemDetail = lazy(() => import("@/pages/StockItemDetail"));
export const SalesReport = lazy(() => import("@/pages/SalesReport"));
export const CompanyTransfer = lazy(() => import("@/pages/CompanyTransfer"));
export const SalesToolsHub = lazy(() => import("@/pages/SalesToolsHub"));
export const PartiesHub = lazy(() => import("@/pages/PartiesHub"));
export const EditSupplier = lazy(() => import("@/pages/EditSupplier"));
export const SupplierProformas = lazy(() => import("@/pages/SupplierProformas"));
export const SupplierProfitCheck = lazy(() => import("@/pages/SupplierProfitCheck"));
export const SupplierProfitReconciliation = lazy(() => import("@/pages/SupplierProfitReconciliation"));
export const ContainerVerification = lazy(() => import("@/pages/ContainerVerification"));
export const BaleProducts = lazy(() => import("@/pages/BaleProducts"));
export const OrphanedRecords = lazy(() => import("@/pages/OrphanedRecords"));
export const DeletedItems = lazy(() => import("@/pages/DeletedItems"));
export const ChatbotSettings = lazy(() => import("@/pages/ChatbotSettings"));
export const NotificationSettings = lazy(() => import("@/pages/NotificationSettings"));
export const AccountGroups = lazy(() => import("@/pages/AccountGroups"));
export const PurchaseOrderEdit = lazy(() => import("@/pages/PurchaseOrderEdit"));
export const OffloadDetail = lazy(() => import("@/pages/OffloadDetail"));
export const StockItemHistory = lazy(() => import("@/pages/StockItemHistory"));
export const StockItemVouchers = lazy(() => import("@/pages/StockItemVouchers"));
export const LocationMonthlySummary = lazy(() => import("@/pages/LocationMonthlySummary"));
export const LocationVouchers = lazy(() => import("@/pages/LocationVouchers"));
export const OpeningStockSummary = lazy(() => import("@/pages/OpeningStockSummary"));
export const OpeningStockDetail = lazy(() => import("@/pages/OpeningStockDetail"));
export const ClosingStockSummary = lazy(() => import("@/pages/ClosingStockSummary"));
export const ClosingStockDetail = lazy(() => import("@/pages/ClosingStockDetail"));
export const LedgerMonthlySummary = lazy(() => import("@/pages/LedgerMonthlySummary"));
export const LedgerVouchers = lazy(() => import("@/pages/LedgerVouchers"));
export const VoucherDetail = lazy(() => import("@/pages/VoucherDetail"));
export const BarcodeLookup = lazy(() => import("@/pages/BarcodeLookup"));
export const BarcodeManager = lazy(() => import("@/pages/BarcodeManager"));
export const ImportCycleDiagnostics = lazy(() => import("@/pages/ImportCycleDiagnostics"));
export const InventoryRepair = lazy(() => import("@/pages/InventoryRepair"));
export const BalanceRepair = lazy(() => import("@/pages/BalanceRepair"));
export const ConvergenceReconciliation = lazy(() => import("@/pages/ConvergenceReconciliation"));
export const NetProfitDetails = lazy(() => import("@/pages/NetProfitDetails"));
export const NetProfitReport = lazy(() => import("@/pages/NetProfitReport"));
export const CompanyDataReset = lazy(() => import("@/pages/CompanyDataReset"));
export const AccountMigration = lazy(() => import("@/pages/AccountMigration"));
export const AccountTransfer = lazy(() => import("@/pages/AccountTransfer"));
export const StockTransferOrder = lazy(() => import("@/pages/StockTransferOrder"));
export const OptionalVouchers = lazy(() => import("@/pages/OptionalVouchers"));
export const BaleLedger = lazy(() => import("@/pages/BaleLedger"));
export const SalesReportDetail = lazy(() => import("@/pages/SalesReportDetail"));
export const StockInSalesReport = lazy(() => import("@/pages/StockInSalesReport"));
export const ItemMarketAnalysis = lazy(() => import("@/pages/ItemMarketAnalysis"));
export const SalesReportComparison = lazy(() => import("@/pages/SalesReportComparison"));
export const ConflictCenter = lazy(() => import("@/pages/ConflictCenter"));
export const Chat = lazy(() => import("@/pages/Chat"));
export const SpreadsheetEditor = lazy(() => import("@/pages/SpreadsheetEditor"));
export const LiveSheets = lazy(() => import("@/pages/LiveSheets"));
export const MySettings = lazy(() => import("@/pages/MySettings"));
export const IntercompanyLinks = lazy(() => import("@/pages/IntercompanyLinks"));
export const IntercompanyRequests = lazy(() => import("@/pages/IntercompanyRequests"));

// ── POS pages ─────────────────────────────────────────────────────────────────
export const POS = lazy(() => import("@/pages/pos/POS"));
export const POSPage = lazy(() => import("@/pages/pos/POSPage"));
export const POSImport = lazy(() => import("@/pages/pos/POSImport"));
export const POSItemReplacement = lazy(() => import("@/pages/POSItemReplacement"));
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
export const FactoryLocationInventory = lazy(() => import("@/pages/factory/factorylocationinventory/FactoryLocationInventory"));
export const ProductionRawStock = lazy(() => import("@/pages/factory/production-raw-stock/ProductionRawStock"));
export const RawStockRecalculate = lazy(() => import("@/pages/factory/production-raw-stock/RawStockRecalculate"));
export const FactoryOpeningBalanceEdit = lazy(() => import("@/pages/factory/opening-balance-edit/FactoryOpeningBalanceEdit"));
export const BaleStockEntry = lazy(() => import("@/pages/factory/bale-stock-entry/BaleStockEntry"));
export const BalesHistory = lazy(() => import("@/pages/factory/baleshistory/BalesHistory"));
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
export const FactoryNetPositionDetails = lazy(() => import("@/pages/factory/factorynetposition/FactoryNetPositionDetails"));
export const FactoryFinancialSnapshot = lazy(() => import("@/pages/factory/factoryfinancialsnapshot/FactoryFinancialSnapshot"));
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
export const FactoryPayrollHub = lazy(() => import("@/pages/factory/payroll-hub/FactoryPayrollHub"));
export const FactorySheetsAndSacks = lazy(() => import("@/pages/factory/factorysheetsandsacks/FactorySheetsAndSacks"));
export const FactoryBrokerVisualStatement = lazy(() => import("@/pages/factory/broker-visual-statement/FactoryBrokerVisualStatement"));
export const FactoryCustomerStatement = lazy(() => import("@/pages/factory/factorycustomerstatement/FactoryCustomerStatement"));
export const FactoryInvoicing = lazy(() => import("@/pages/factory/FactoryInvoicing"));
export const FactoryPOS = lazy(() => import("@/pages/factory/factorypos/FactoryPOS"));
export const FactoryInvoiceCreate = lazy(() => import("@/pages/factory/invoice-create/FactoryInvoiceCreate"));
export const FactoryDispatchLoadings = lazy(() => import("@/pages/factory/FactoryDispatchLoadings"));
export const FactoryDispatchBatchDetail = lazy(() => import("@/pages/factory/factorydispatchbatchdetail/FactoryDispatchBatchDetail"));
export const FactoryDispatchBatchScan = lazy(() => import("@/pages/factory/dispatch-batch-scan/FactoryDispatchBatchScan"));
export const FactoryBaleTracking = lazy(() => import("@/pages/factory/bale-tracking/FactoryBaleTracking"));
export const FactoryStockAllocationV5 = lazy(() => import("@/pages/factory/factorystockallocationv5/FactoryStockAllocationV5"));
export const ProformaAddLine = lazy(() => import("@/pages/factory/proforma-add-line/ProformaAddLine"));
export const FactoryPriceList = lazy(() => import("@/pages/factory/price-list/FactoryPriceList"));
export const FactoryPendingInvoiceVerify = lazy(() => import("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerify"));
export const FactoryContainerLoadingScan = lazy(() => import("@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan"));
export const FactoryInvoiceLoadingScan = lazy(() => import("@/pages/factory/factoryinvoiceloadingscan/FactoryInvoiceLoadingScan"));
export const FactoryTransporters = lazy(() => import("@/pages/factory/transporters/FactoryTransporters"));
export const FactoryDashboardIntel = lazy(() => import("@/pages/factory/dashboard/FactoryDashboard"));
export const FactoryKpis = lazy(() => import("@/pages/factory/kpis/FactoryKpis"));
export const FactoryAlerts = lazy(() => import("@/pages/factory/FactoryAlerts"));
export const FactorySupplierHub = lazy(() => import("@/pages/factory/supplier-hub/FactorySupplierHub"));
export const FactoryFinancialHub = lazy(() => import("@/pages/factory/FactoryFinancialHub"));
export const FactoryProductionIntelHub = lazy(() => import("@/pages/factory/production-intel-hub/FactoryProductionIntelHub"));
export const WasteDispatchPage = lazy(() => import("@/pages/factory/wastedispatch/WasteDispatch"));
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
