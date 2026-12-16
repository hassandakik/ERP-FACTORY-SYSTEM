/**
 * Wave 4 — pages mounted with data, not just their empty state.
 *
 * The page-mount suites (renders-uncovered-pages, wave4-page-mounts) prove a
 * page's component graph mounts with empty API responses. Most row-rendering,
 * formatting and derived-total code only runs once there is data, so this
 * suite mounts the same pages again with every GET answered by three generic
 * records. The payload is an array that also carries the paginated envelope
 * fields (items, rows, data, total, page...) so both response shapes resolve.
 *
 * Every page must still show its landmark with data loaded (a page that
 * crashes on its first real row fails here). Pages marked showsRows must also
 * render the seeded rows, which is the positive path of a list page.
 */
import React from "react";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "./helpers";
import { pageState, resetPageState, stubSeededFetch } from "./pageMocks";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);

interface PageCase {
  name: string;
  load: () => Promise<Record<string, unknown>>;
  landmark: string;
  factory?: boolean;
  showsRows?: boolean;
  /** Responses for endpoints whose contract is not the generic seeded record list. */
  fetchOverrides?: Record<string, () => unknown>;
}

const PAGES: PageCase[] = [
  {
    name: "AdvancedRestrictionsPanel",
    load: () => import("@/components/AdvancedRestrictionsPanel"),
    landmark: "input-permission-search",
  },
  {
    name: "NotificationsCenter",
    load: () => import("@/components/NotificationsCenter"),
    landmark: "button-notifications-bell",
  },
  {
    name: "StockNameUpdateImport",
    load: () => import("@/components/StockNameUpdateImport"),
    landmark: "input-update-stock-names-file",
  },
  {
    name: "AccountGroups",
    load: () => import("@/pages/account-groups/AccountGroups"),
    landmark: "button-mode-display-groups",
  },
  {
    name: "AccountMigration",
    load: () => import("@/pages/account-migration/AccountMigration"),
    landmark: "select-source-company",
    // Saved moves are listed with the accounts they moved.
    fetchOverrides: {
      "/api/admin/account-migration/pending": () => [
        {
          migrationId: "mig-1",
          srcCompanyId: 1,
          destCompanyId: 2,
          accountIds: [11],
          movedVoucherIds: [21],
          accounts: [{ accountId: 11, originalCode: "1100", finalCode: "1100-M" }],
        },
      ],
    },
  },
  {
    name: "AiValidationPage",
    load: () => import("@/pages/ai-validation-page/AiValidationPage"),
    landmark: "select-validation-type-trigger",
  },
  { name: "Analytics", load: () => import("@/pages/analytics/Analytics"), landmark: "select-analytics-section" },
  {
    name: "BalanceRepair",
    load: () => import("@/pages/balance-repair/BalanceRepair"),
    landmark: "button-scan-balances",
  },
  {
    name: "BaleProductsBilingual",
    load: () => import("@/pages/bale-products-bilingual/BaleProductsBilingual"),
    landmark: "select-translation-status",
    showsRows: true,
  },
  { name: "BarcodeManager", load: () => import("@/pages/barcode-manager/BarcodeManager"), landmark: "button-upload" },
  { name: "Chat", load: () => import("@/pages/chat/Chat"), landmark: "chat-page" },
  { name: "ChatbotSettings", load: () => import("@/pages/chatbot-settings/ChatbotSettings"), landmark: "tab-users" },
  {
    name: "CompanyDataReset",
    load: () => import("@/pages/company-data-reset/CompanyDataReset"),
    landmark: "select-company",
  },
  {
    name: "CompanyTransfer",
    load: () => import("@/pages/company-transfer/CompanyTransfer"),
    landmark: "rule-section-PROPERTIES",
    showsRows: true,
  },
  { name: "ConflictCenter", load: () => import("@/pages/ConflictCenter"), landmark: "btn-refresh-conflicts" },
  { name: "Customers", load: () => import("@/pages/parties-hub/Customers"), landmark: "button-create-customer" },
  {
    name: "ImportCycleDiagnostics",
    load: () => import("@/pages/import-cycle-diagnostics/ImportCycleDiagnostics"),
    landmark: "button-refresh",
  },
  {
    name: "IntercompanyLinks",
    load: () => import("@/pages/intercompany-links/IntercompanyLinks"),
    landmark: "button-create-link",
  },
  {
    name: "IntercompanyRequests",
    load: () => import("@/pages/intercompany-requests/IntercompanyRequests"),
    landmark: "select-trigger-status",
    showsRows: true,
  },
  {
    name: "InventoryRepair",
    load: () => import("@/pages/inventory-repair/InventoryRepair"),
    landmark: "button-preview-discrepancies",
  },
  {
    name: "LiveSheets",
    load: () => import("@/pages/live-sheets/LiveSheets"),
    landmark: "button-add-sheet",
    showsRows: true,
  },
  { name: "MixBatches", load: () => import("@/pages/mixbatches/MixBatches"), landmark: "button-report" },
  { name: "MySettings", load: () => import("@/pages/MySettings"), landmark: "select-date-format" },
  {
    name: "NetProfitReport",
    load: () => import("@/pages/net-profit-report/NetProfitReport"),
    landmark: "select-period",
  },
  {
    name: "NotificationSettings",
    load: () => import("@/pages/notification-settings/NotificationSettings"),
    landmark: "card-event-LOADING_STARTED",
  },
  {
    name: "OffloadDetail",
    load: () => import("@/pages/offload-detail/OffloadDetail"),
    landmark: "button-back-offload",
  },
  {
    name: "OptionalVouchers",
    load: () => import("@/pages/optional-vouchers/OptionalVouchers"),
    landmark: "select-voucher-type",
    showsRows: true,
  },
  {
    name: "OrphanedRecords",
    load: () => import("@/pages/orphaned-records/OrphanedRecords"),
    landmark: "heading-unbalanced-vouchers",
  },
  { name: "POImport", load: () => import("@/pages/poimport/POImport"), landmark: "button-download-template" },
  {
    name: "POSItemReplacement",
    load: () => import("@/pages/item-replacement/POSItemReplacement"),
    landmark: "select-pos-replacement-location",
  },
  {
    name: "SalesReportComparison",
    load: () => import("@/pages/sales-report-comparison/SalesReportComparison"),
    landmark: "input-start-date",
  },
  {
    name: "StockInSalesReportComparison",
    load: () => import("@/pages/stock-in-sales-report/StockInSalesReportComparison"),
    landmark: "period-filter-stock-in-sales-comparison",
  },
  {
    name: "StockItemVouchers",
    load: () => import("@/pages/stock-item-vouchers/StockItemVouchers"),
    landmark: "period-filter",
  },
  {
    name: "StockTransfers",
    load: () => import("@/pages/sales-tools-hub/StockTransfers"),
    landmark: "period-filter-dropdown",
  },
  {
    name: "TransporterStatement",
    load: () => import("@/pages/transporterstatement/TransporterStatement"),
    landmark: "trigger-transporter",
  },
  {
    name: "TabTruckLocation",
    load: () => import("@/pages/git-mockup/TabTruckLocation"),
    landmark: "btn-truck-mode-session",
  },
  {
    name: "UpdateCategoriesTab",
    load: () => import("@/pages/import-stock-items/UpdateCategoriesTab"),
    landmark: "button-download-categories-template",
  },
  { name: "AdvancesTab", load: () => import("@/pages/payroll/AdvancesTab"), landmark: "select-worker-filter" },
  {
    name: "BaleProductImages",
    load: () => import("@/pages/factory/BaleProductImages"),
    landmark: "bale-product-images-page",
    factory: true,
    showsRows: true,
  },
  {
    name: "BaleStockEntry",
    load: () => import("@/pages/factory/bale-stock-entry/BaleStockEntry"),
    landmark: "button-label-print-settings",
    factory: true,
  },
  {
    name: "CustomerLoading",
    load: () => import("@/pages/factory/bales-hub/CustomerLoading"),
    landmark: "customer-loading-page",
    factory: true,
  },
  {
    name: "CustomerLogosSettings",
    load: () => import("@/pages/factory/CustomerLogosSettings"),
    landmark: "select-logo-customer",
    factory: true,
  },
  {
    name: "DailyScan",
    load: () => import("@/pages/factory/bale-stock-entry/DailyScan"),
    landmark: "button-daily-scan-prev-day",
    factory: true,
  },
  {
    name: "FactoryBaleRelabeling",
    load: () => import("@/pages/factory/factorybalerelabeling/FactoryBaleRelabeling"),
    landmark: "factory-bale-relabeling-page",
    factory: true,
  },
  {
    name: "FactoryBrokerVisualStatement",
    load: () => import("@/pages/factory/broker-visual-statement/FactoryBrokerVisualStatement"),
    landmark: "select-broker",
    factory: true,
  },
  {
    name: "FactoryContainerCreate",
    load: () => import("@/pages/factory/container-create/FactoryContainerCreate"),
    landmark: "input-container-number",
    factory: true,
  },
  {
    name: "FactoryContainers",
    load: () => import("@/pages/factory/factory-containers/FactoryContainers"),
    landmark: "button-view-list",
    factory: true,
  },
  {
    name: "FactoryEmployeeAdvancesTab",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeeAdvancesTab"),
    landmark: "select-emp-filter",
    factory: true,
  },
  {
    name: "FactoryEmployeeBonusesTab",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeeBonusesTab"),
    landmark: "select-bonus-emp-filter",
    factory: true,
  },
  {
    name: "FactoryEmployeePayrollTab",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeePayrollTab"),
    landmark: "button-run-payroll",
    factory: true,
  },
  {
    name: "FactoryEmployeeWithdrawalsTab",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTab"),
    landmark: "button-withdraw-single",
    factory: true,
  },
  {
    name: "FactoryEmployees",
    load: () => import("@/pages/factory/employees/FactoryEmployees"),
    landmark: "input-employee-search",
    factory: true,
  },
  {
    name: "FactoryPendingInvoices",
    load: () => import("@/pages/factory/pending-invoices/FactoryPendingInvoices"),
    landmark: "filter-tabs",
    factory: true,
  },
  {
    name: "FactoryPendingLoadings",
    load: () => import("@/pages/factory/pendingloadings/FactoryPendingLoadings"),
    landmark: "card-load-1",
    factory: true,
    showsRows: true,
  },
  {
    name: "FactoryPriceList",
    load: () => import("@/pages/factory/price-list/FactoryPriceList"),
    landmark: "input-price-upload-file",
    factory: true,
    showsRows: true,
  },
  {
    name: "FactorySupplierReport",
    load: () => import("@/pages/factory/FactorySupplierReport"),
    landmark: "input-start-date",
    factory: true,
  },
  {
    name: "FactorySupplierStatement",
    load: () => import("@/pages/factory/supplier-statement/FactorySupplierStatement"),
    landmark: "select-supplier",
    factory: true,
  },
  {
    name: "FactoryTransporters",
    load: () => import("@/pages/factory/transporters/FactoryTransporters"),
    landmark: "button-add-transporter",
    factory: true,
    showsRows: true,
    fetchOverrides: {
      "/api/factory/transporters": () => [
        {
          id: 1,
          companyId: 1,
          name: "Name 1",
          phone: "+260 1",
          totalCharged: 125,
          totalPaid: 75,
          outstanding: 50,
        },
      ],
    },
  },
  {
    name: "FactoryWaste",
    load: () => import("@/pages/factory/waste/FactoryWaste"),
    landmark: "period-filter-dropdown",
    factory: true,
  },
  {
    name: "FactoryWorkerBonusesTab",
    load: () => import("@/pages/factory/workers-hub/FactoryWorkerBonusesTab"),
    landmark: "select-worker-filter",
    factory: true,
  },
  {
    name: "LabelBannersSettings",
    load: () => import("@/pages/factory/label-banners-settings/LabelBannersSettings"),
    landmark: "card-add-color",
    factory: true,
  },
  {
    name: "MergeBaleProducts",
    load: () => import("@/pages/factory/merge-bale-products/MergeBaleProducts"),
    landmark: "input-merge-search",
    factory: true,
    showsRows: true,
  },
  {
    name: "ProductionRawStock",
    load: () => import("@/pages/factory/production-raw-stock/ProductionRawStock"),
    landmark: "production-raw-stock-page",
    factory: true,
    showsRows: true,
  },
  {
    name: "ProformaAddLine",
    load: () => import("@/pages/factory/proforma-add-line/ProformaAddLine"),
    landmark: "button-autosave-toggle",
    factory: true,
    showsRows: true,
  },
  {
    name: "FactoryBaleProductAllMonths",
    load: () => import("@/pages/factory/bale-product-history/FactoryBaleProductAllMonths"),
    landmark: "text-bale-count",
    factory: true,
  },
  {
    name: "FactoryBaleProductMonthDetail",
    load: () => import("@/pages/factory/bale-product-history/FactoryBaleProductMonthDetail"),
    landmark: "text-bale-count",
    factory: true,
  },
  {
    name: "ContainerListView",
    load: () => import("@/pages/factory/factory-containers/ContainerListView"),
    // The search box needs the parent's setter; the status filter is always rendered.
    landmark: "select-filter-status",
    factory: true,
  },
  {
    name: "DeductionsView",
    load: () => import("@/pages/factory/factoryadvancestab/components/DeductionsView"),
    landmark: "button-add-deduction",
    factory: true,
  },
  {
    name: "PerWorkerView",
    load: () => import("@/pages/factory/factoryattendance/components/PerWorkerView"),
    landmark: "select-worker",
    factory: true,
  },
  {
    name: "BaleImport",
    load: () => import("@/pages/factory/factoryimport/components/BaleImport"),
    landmark: "card-upload-bales",
    factory: true,
  },
  {
    name: "OpeningStockImport",
    load: () => import("@/pages/factory/factoryimport/components/OpeningStockImport"),
    landmark: "card-upload-opening-raw-stock",
    factory: true,
  },
  {
    name: "RawStockImport",
    load: () => import("@/pages/factory/factoryimport/components/RawStockImport"),
    landmark: "card-upload-raw-stock",
    factory: true,
  },
  {
    name: "SupplierImport",
    load: () => import("@/pages/factory/factoryimport/components/SupplierImport"),
    landmark: "card-upload-suppliers",
    factory: true,
  },
  {
    name: "ProductComparisonCharts",
    load: () => import("@/pages/factory/productcomparison/ProductComparisonCharts"),
    landmark: "factory-product-comparison",
    factory: true,
  },
  {
    name: "RawStockTable",
    load: () => import("@/pages/factory/production-raw-stock/RawStockTable"),
    landmark: "raw-stock-mobile-list",
    factory: true,
  },
  {
    name: "POSContainerTracking",
    load: () => import("@/pages/pos/POSContainerTracking"),
    landmark: "pos-container-tracking-page",
  },
  { name: "POSCustomers", load: () => import("@/pages/pos/POSCustomers"), landmark: "input-search-customers" },
  { name: "PosTransferOrders", load: () => import("@/pages/pos/PosTransferOrders"), landmark: "input-date-filter" },
  {
    name: "AgentDutyWhatsAppSection",
    load: () => import("@/pages/settings/AgentDutyWhatsAppSection"),
    landmark: "button-toggle-agent-duty-wa",
  },
  {
    name: "CompaniesTab",
    load: () => import("@/pages/settings/CompaniesTab"),
    landmark: "button-add-company",
    showsRows: true,
  },
  {
    name: "ContainersWhatsAppSection",
    load: () => import("@/pages/settings/ContainersWhatsAppSection"),
    landmark: "button-toggle-containers-wa",
  },
  {
    name: "ExportAccountsSection",
    load: () => import("@/pages/settings/ExportAccountsSection"),
    landmark: "badge-selected-count",
    showsRows: true,
  },
  {
    name: "PosWhatsAppSection",
    load: () => import("@/pages/settings/PosWhatsAppSection"),
    landmark: "badge-pos-api-status",
    showsRows: true,
  },
  { name: "PriceGroupsTab", load: () => import("@/pages/settings/PriceGroupsTab"), landmark: "button-add-price-group" },
  {
    name: "RemoteSupportWatchDialog",
    load: () => import("@/pages/settings/RemoteSupportWatchDialog"),
    landmark: "dialog-watch-user",
  },
  {
    name: "TransferWhatsAppSection",
    load: () => import("@/pages/settings/TransferWhatsAppSection"),
    landmark: "button-toggle-transfer-wa",
  },
  {
    name: "WhatsAppExportSection",
    load: () => import("@/pages/settings/WhatsAppExportSection"),
    landmark: "button-whatsapp-section-toggle",
  },
  {
    name: "BulkMergeStockItemsCard",
    load: () => import("@/pages/settings/datatoolstab/components/BulkMergeStockItemsCard"),
    landmark: "button-bulk-merge-template",
  },
  {
    name: "MergeStockItemsCard",
    load: () => import("@/pages/settings/datatoolstab/components/MergeStockItemsCard"),
    landmark: "merge-keep-item",
  },
  { name: "SpReports", load: () => import("@/pages/sp/SpReports"), landmark: "tabs-sp-reports" },
  { name: "SpSetupPanel", load: () => import("@/pages/sp/SpSetupPanel"), landmark: "button-sp-setup" },
  {
    name: "StockAdjustmentForm",
    load: () => import("@/pages/vouchers/StockAdjustmentForm"),
    landmark: "select-adjustment-location",
    showsRows: true,
  },
  {
    name: "StockTransferForm",
    load: () => import("@/pages/vouchers/StockTransferForm"),
    landmark: "select-destination-location",
    showsRows: true,
  },
  {
    name: "StockTransferOrder",
    load: () => import("@/pages/stock-transfer-order/StockTransferOrder"),
    landmark: "select-destination",
  },
  {
    name: "StockEntryHistory",
    load: () => import("@/pages/stockentryhistory/StockEntryHistory"),
    landmark: "button-view-condensed",
  },
  {
    name: "StockItems",
    load: () => import("@/pages/stock-hub/StockItems"),
    landmark: "button-add-item",
    showsRows: true,
  },
  {
    name: "StockOTW",
    load: () => import("@/pages/stockotw/StockOTW"),
    landmark: "button-export-excel",
    showsRows: true,
    // Stock OTW requests the dictionary-compressed stock-otw-v2 contract.
    fetchOverrides: {
      "/api/containers/otw-items": () => ({
        c: [["CONT1", "Supp 1"]],
        i: [{ n: "Item 1", g: null, c: null, r: [[0, 2, 20]] }],
      }),
    },
  },
  { name: "ImportStockItems", load: () => import("@/pages/ImportStockItems"), landmark: "button-back" },
  { name: "AccountsLegacy", load: () => import("@/pages/accounts/AccountsLegacy"), landmark: "button-create-account" },
  {
    name: "SalesReportDetail",
    load: () => import("@/pages/salesreportdetail/SalesReportDetail"),
    landmark: "button-back-to-sales-report",
  },
  {
    name: "SpreadsheetEditor",
    load: () => import("@/pages/spreadsheet-editor/SpreadsheetEditor"),
    landmark: "input-upload-xlsx",
    showsRows: true,
  },
  {
    name: "FactorySuppliers",
    load: () => import("@/pages/factory/factory-suppliers/FactorySuppliers"),
    landmark: "select-supplier-filter",
    factory: true,
  },
  {
    name: "FactoryPendingInvoiceVerify",
    load: () => import("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerify"),
    landmark: "text-total-loaded-bales",
    factory: true,
  },
  {
    name: "FactoryLocationInventory",
    load: () => import("@/pages/factory/factorylocationinventory/FactoryLocationInventory"),
    landmark: "button-export-all-locations",
    factory: true,
    showsRows: true,
  },
  {
    name: "GroundScan",
    load: () => import("@/pages/factory/bale-stock-entry/GroundScan"),
    landmark: "input-ground-scan",
    factory: true,
  },
  {
    name: "FactoryStatusBuilder",
    load: () => import("@/pages/factory/dailyproductionreport/FactoryStatusBuilder"),
    landmark: "sb-button-export-excel",
    factory: true,
    showsRows: true,
  },
  {
    name: "FactoryProformas",
    load: () => import("@/pages/factory/factory-proformas/FactoryProformas"),
    landmark: "select-customer",
    factory: true,
  },
  {
    name: "FactorySettings",
    load: () => import("@/pages/factory/factorysettings/FactorySettings"),
    landmark: "button-enable-all",
    factory: true,
  },
  {
    name: "WipersReEntry",
    load: () => import("@/pages/factory/wipersreentry/WipersReEntry"),
    landmark: "tab-wipers-re-entry",
    factory: true,
  },
  {
    name: "BaleProducts",
    load: () => import("@/pages/baleproducts/BaleProducts"),
    landmark: "button-create-product",
    showsRows: true,
  },
  {
    name: "FactoryInvoiceCreate",
    load: () => import("@/pages/factory/invoice-create/FactoryInvoiceCreate"),
    landmark: "badge-bale-count",
    factory: true,
  },
  {
    name: "FactoryContainerLoadingScan",
    load: () => import("@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan"),
    landmark: "button-start-loading",
    factory: true,
  },
  {
    name: "FactoryShippingContainers",
    load: () => import("@/pages/factory/dailyproductionreport/FactoryShippingContainers"),
    landmark: "input-search",
    factory: true,
    showsRows: true,
  },
  {
    name: "FactoryInvoices",
    load: () => import("@/pages/factory/factoryinvoices/FactoryInvoices"),
    landmark: "filter-tabs",
    factory: true,
  },
  {
    name: "WasteDispatch",
    load: () => import("@/pages/factory/wastedispatch/WasteDispatch"),
    landmark: "input-scan-ref",
    factory: true,
  },
  {
    name: "StockEntryTab",
    load: () => import("@/pages/factory/bale-stock-entry/StockEntryTab"),
    landmark: "input-scan-product",
    factory: true,
  },
  {
    name: "POSPriceList",
    load: () => import("@/pages/pos/POSPriceList"),
    landmark: "button-mobile-location-all",
    showsRows: true,
  },
  { name: "POSImport", load: () => import("@/pages/pos/POSImport"), landmark: "button-validate" },
  {
    name: "ContainerVerification",
    load: () => import("@/pages/containerverification/ContainerVerification"),
    landmark: "button-import-loaded",
  },
  {
    name: "SupplierProformas",
    load: () => import("@/pages/supplier-proformas/SupplierProformas"),
    landmark: "button-create-proforma",
  },
  { name: "DataToolsTab", load: () => import("@/pages/settings/DataToolsTab"), landmark: "button-open-stock-import" },
  {
    name: "CombinedInventory",
    load: () => import("@/pages/stockotw/CombinedInventory"),
    landmark: "button-refresh-inventory",
  },
  { name: "Agents", load: () => import("@/pages/agents/Agents"), landmark: "button-add-agent", showsRows: true },
  {
    name: "FactoryInsurance",
    load: () => import("@/pages/factory/payroll-hub/FactoryInsurance"),
    landmark: "button-add-member",
    factory: true,
    showsRows: true,
  },
  {
    name: "FactoryReprintLabels",
    load: () => import("@/pages/factory/reprint-labels/FactoryReprintLabels"),
    landmark: "button-label-print-settings",
    factory: true,
  },
];

const SEEDED_ROW_TEXT = /Name 1|Item 1|Cust 1|Supp 1|CONT1|Desc 1/;

describe("wave 4 populated page mounts", () => {
  beforeEach(() => {
    resetPageState();
    stubSeededFetch();
  });

  for (const { name, load, landmark, factory, showsRows, fetchOverrides } of PAGES) {
    it(`${name} renders ${landmark}${showsRows ? " and its rows" : ""} with data loaded`, async () => {
      if (fetchOverrides) stubSeededFetch(fetchOverrides);
      if (factory) {
        pageState.companyType = "factory";
        pageState.appMode = "factory";
      }

      // StockOTW consumes the production dictionary-compressed v2 contract.
      // Exercise that real select/expansion path instead of feeding it the
      // generic flat rows used by the rest of this broad page-mount matrix.
      if (name === "StockOTW") {
        stubSeededFetch({
          "containers?profile=otw-summary": () => [
            { id: 1, status: "OTW", containerNumber: "CONT1", grandTotal: "250" },
          ],
          "otw-items?profile=stock-otw-v2": () => ({
            c: [["CONT1", "Supp 1"]],
            i: [{ n: "Item 1", g: "Grade A", c: "Category A", r: [[0, 10, 250]] }],
          }),
        });
      }

      const module = await load();
      const Component = (module.default ??
        module[name] ??
        Object.values(module).find((value) => typeof value === "function")) as React.ComponentType;

      renderWithProviders(<Component />);
      expect(await screen.findByTestId(landmark)).toBeInTheDocument();
      if (showsRows) {
        await vi.waitFor(() => expect(document.body.textContent).toMatch(SEEDED_ROW_TEXT));
      }
    });
  }
});
