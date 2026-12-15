/**
 * Wave 4 — every remaining zero-coverage page mounts and shows its own control.
 *
 * `renders-uncovered-pages.test.tsx` did this for the twenty biggest pages.
 * This suite extends the same contract to the rest of the pages and
 * page-level components that no test had ever imported: each one mounts
 * under the shared deterministic context mocks (`pageMocks.tsx`) and must show
 * a control only that page has — not a generic page title or the keyboard
 * cursor buttons every page carries. A page that mounted into its error state,
 * or whose landmark was renamed or dropped, fails here.
 *
 * Landmarks were read off the rendered DOM of each page and are the first
 * page-specific `data-testid` it shows with empty API data. Factory pages mount
 * with a factory company and factory app mode, as they do behind the factory
 * route guard.
 */
import React from "react";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "./helpers";
import { pageState, resetPageState, stubFetchRoutes } from "./pageMocks";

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
}

const PAGES: PageCase[] = [
  // Shared components.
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

  // ERP.
  {
    name: "AICommandCenter",
    load: () => import("@/pages/ai-command-center/AICommandCenter"),
    landmark: "textarea-instruction",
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
  },
  { name: "BarcodeManager", load: () => import("@/pages/barcode-manager/BarcodeManager"), landmark: "button-upload" },
  { name: "BatchDetail", load: () => import("@/pages/batch-detail/BatchDetail"), landmark: "button-edit-batch" },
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
  },
  {
    name: "InventoryRepair",
    load: () => import("@/pages/inventory-repair/InventoryRepair"),
    landmark: "button-preview-discrepancies",
  },
  { name: "LiveSheets", load: () => import("@/pages/live-sheets/LiveSheets"), landmark: "button-add-sheet" },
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

  // Factory.
  {
    name: "BaleProductImages",
    load: () => import("@/pages/factory/BaleProductImages"),
    landmark: "bale-product-images-page",
    factory: true,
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
    landmark: "button-start-new",
    factory: true,
  },
  {
    name: "FactoryPriceList",
    load: () => import("@/pages/factory/price-list/FactoryPriceList"),
    landmark: "input-price-upload-file",
    factory: true,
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
  },
  {
    name: "ProductionRawStock",
    load: () => import("@/pages/factory/production-raw-stock/ProductionRawStock"),
    landmark: "production-raw-stock-page",
    factory: true,
  },
  {
    name: "ProductionSummary",
    load: () => import("@/pages/factory/production-summary/ProductionSummary"),
    landmark: "text-total-bales",
    factory: true,
  },
  {
    name: "ProformaAddLine",
    load: () => import("@/pages/factory/proforma-add-line/ProformaAddLine"),
    landmark: "button-autosave-toggle",
    factory: true,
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

  // POS and retail.
  {
    name: "POSContainerTracking",
    load: () => import("@/pages/pos/POSContainerTracking"),
    landmark: "pos-container-tracking-page",
  },
  { name: "POSCustomers", load: () => import("@/pages/pos/POSCustomers"), landmark: "input-search-customers" },
  { name: "POSDaybook", load: () => import("@/pages/pos/POSDaybook"), landmark: "pos-daybook-period-filter" },
  { name: "PosTransferOrders", load: () => import("@/pages/pos/PosTransferOrders"), landmark: "input-date-filter" },

  // Settings.
  {
    name: "ActiveSessionsTab",
    load: () => import("@/pages/settings/ActiveSessionsTab"),
    landmark: "button-refresh-sessions",
  },
  {
    name: "AgentDutyWhatsAppSection",
    load: () => import("@/pages/settings/AgentDutyWhatsAppSection"),
    landmark: "button-toggle-agent-duty-wa",
  },
  { name: "CompaniesTab", load: () => import("@/pages/settings/CompaniesTab"), landmark: "button-add-company" },
  {
    name: "ContainersWhatsAppSection",
    load: () => import("@/pages/settings/ContainersWhatsAppSection"),
    landmark: "button-toggle-containers-wa",
  },
  {
    name: "ExportAccountsSection",
    load: () => import("@/pages/settings/ExportAccountsSection"),
    landmark: "badge-selected-count",
  },
  {
    name: "PosWhatsAppSection",
    load: () => import("@/pages/settings/PosWhatsAppSection"),
    landmark: "badge-pos-api-status",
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

  // Supplier Partner and properties.
  { name: "SpReports", load: () => import("@/pages/sp/SpReports"), landmark: "tabs-sp-reports" },
  { name: "SpSetupPanel", load: () => import("@/pages/sp/SpSetupPanel"), landmark: "button-sp-setup" },
];

describe("wave 4 page mounts", () => {
  beforeEach(() => {
    resetPageState();
    stubFetchRoutes();
  });

  for (const { name, load, landmark, factory } of PAGES) {
    it(`${name} mounts and renders ${landmark}`, async () => {
      if (factory) {
        pageState.companyType = "factory";
        pageState.appMode = "factory";
      }
      const module = await load();
      const Component = (module.default ??
        module[name] ??
        Object.values(module).find((value) => typeof value === "function")) as React.ComponentType;
      expect(Component, `${name} must export a component`).toBeTypeOf("function");

      renderWithProviders(<Component />);
      expect(await screen.findByTestId(landmark)).toBeInTheDocument();
    });
  }
});
