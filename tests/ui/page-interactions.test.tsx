/**
 * Wave 4 — press every button on every populated page.
 *
 * The mount suites prove pages render; most dialogs, tab panels, menus and
 * handlers only run when a control is used. This sweep mounts each page with
 * seeded rows (same payload as wave4-populated-page-mounts) and presses each
 * of its first 30 test-id'd buttons in turn, closing whatever opened with
 * Escape. A handler that throws, a dialog that crashes on real data, or an
 * async failure surfaced as an uncaught error fails the page's case.
 *
 * Downloads, printing and new windows are stubbed so export buttons run their
 * workbook/PDF code without leaving the test. Pages whose buttons need data
 * shapes the generic seed cannot provide are covered by their own behaviour
 * suites instead of being listed here.
 */
import { defined } from "@shared/defined";
import React from "react";
import { act, fireEvent } from "@testing-library/react";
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

const MAX_BUTTONS = 30;

const PAGES: Array<{
  name: string;
  load: () => Promise<Record<string, unknown>>;
  factory?: boolean;
  /** Payloads for endpoints whose rows nest the record (see stubSeededFetch). */
  seedRoutes?: Record<string, () => unknown>;
}> = [
  { name: "AdvancedRestrictionsPanel", load: () => import("@/components/AdvancedRestrictionsPanel") },
  { name: "NotificationsCenter", load: () => import("@/components/NotificationsCenter") },
  { name: "StockNameUpdateImport", load: () => import("@/components/StockNameUpdateImport") },
  { name: "AccountGroups", load: () => import("@/pages/account-groups/AccountGroups") },
  {
    name: "AccountMigration",
    load: () => import("@/pages/account-migration/AccountMigration"),
    seedRoutes: {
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
  { name: "AiValidationPage", load: () => import("@/pages/ai-validation-page/AiValidationPage") },
  { name: "BaleProductsBilingual", load: () => import("@/pages/bale-products-bilingual/BaleProductsBilingual") },
  { name: "BarcodeManager", load: () => import("@/pages/barcode-manager/BarcodeManager") },
  { name: "Chat", load: () => import("@/pages/chat/Chat") },
  { name: "CompanyDataReset", load: () => import("@/pages/company-data-reset/CompanyDataReset") },
  { name: "CompanyTransfer", load: () => import("@/pages/company-transfer/CompanyTransfer") },
  { name: "ConflictCenter", load: () => import("@/pages/ConflictCenter") },
  { name: "Customers", load: () => import("@/pages/parties-hub/Customers") },
  { name: "ImportCycleDiagnostics", load: () => import("@/pages/import-cycle-diagnostics/ImportCycleDiagnostics") },
  { name: "IntercompanyLinks", load: () => import("@/pages/intercompany-links/IntercompanyLinks") },
  { name: "IntercompanyRequests", load: () => import("@/pages/intercompany-requests/IntercompanyRequests") },
  { name: "LiveSheets", load: () => import("@/pages/live-sheets/LiveSheets") },
  { name: "MixBatches", load: () => import("@/pages/mixbatches/MixBatches") },
  { name: "MySettings", load: () => import("@/pages/MySettings") },
  { name: "NetProfitReport", load: () => import("@/pages/net-profit-report/NetProfitReport") },
  { name: "OffloadDetail", load: () => import("@/pages/offload-detail/OffloadDetail") },
  { name: "OptionalVouchers", load: () => import("@/pages/optional-vouchers/OptionalVouchers") },
  { name: "OrphanedRecords", load: () => import("@/pages/orphaned-records/OrphanedRecords") },
  { name: "POImport", load: () => import("@/pages/poimport/POImport") },
  { name: "POSItemReplacement", load: () => import("@/pages/item-replacement/POSItemReplacement") },
  { name: "SalesReportComparison", load: () => import("@/pages/sales-report-comparison/SalesReportComparison") },
  {
    name: "StockInSalesReportComparison",
    load: () => import("@/pages/stock-in-sales-report/StockInSalesReportComparison"),
  },
  { name: "StockItemVouchers", load: () => import("@/pages/stock-item-vouchers/StockItemVouchers") },
  { name: "StockTransfers", load: () => import("@/pages/sales-tools-hub/StockTransfers") },
  { name: "TransporterStatement", load: () => import("@/pages/transporterstatement/TransporterStatement") },
  { name: "TabTruckLocation", load: () => import("@/pages/git-mockup/TabTruckLocation") },
  { name: "UpdateCategoriesTab", load: () => import("@/pages/import-stock-items/UpdateCategoriesTab") },
  { name: "AdvancesTab", load: () => import("@/pages/payroll/AdvancesTab") },
  { name: "BaleProductImages", load: () => import("@/pages/factory/BaleProductImages"), factory: true },
  { name: "CustomerLoading", load: () => import("@/pages/factory/bales-hub/CustomerLoading"), factory: true },
  { name: "CustomerLogosSettings", load: () => import("@/pages/factory/CustomerLogosSettings"), factory: true },
  {
    name: "FactoryBaleRelabeling",
    load: () => import("@/pages/factory/factorybalerelabeling/FactoryBaleRelabeling"),
    factory: true,
  },
  {
    name: "FactoryContainerCreate",
    load: () => import("@/pages/factory/container-create/FactoryContainerCreate"),
    factory: true,
  },
  {
    name: "FactoryContainers",
    load: () => import("@/pages/factory/factory-containers/FactoryContainers"),
    factory: true,
  },
  {
    name: "FactoryEmployeeAdvancesTab",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeeAdvancesTab"),
    factory: true,
  },
  {
    name: "FactoryEmployeeBonusesTab",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeeBonusesTab"),
    factory: true,
  },
  {
    name: "FactoryEmployeePayrollTab",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeePayrollTab"),
    factory: true,
  },
  {
    name: "FactoryEmployeeWithdrawalsTab",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTab"),
    factory: true,
  },
  { name: "FactoryEmployees", load: () => import("@/pages/factory/employees/FactoryEmployees"), factory: true },
  {
    name: "FactoryPendingInvoices",
    load: () => import("@/pages/factory/pending-invoices/FactoryPendingInvoices"),
    factory: true,
  },
  {
    name: "FactoryPendingLoadings",
    load: () => import("@/pages/factory/pendingloadings/FactoryPendingLoadings"),
    factory: true,
  },
  { name: "FactoryPriceList", load: () => import("@/pages/factory/price-list/FactoryPriceList"), factory: true },
  { name: "FactorySupplierReport", load: () => import("@/pages/factory/FactorySupplierReport"), factory: true },
  {
    name: "FactorySupplierStatement",
    load: () => import("@/pages/factory/supplier-statement/FactorySupplierStatement"),
    factory: true,
  },
  {
    name: "FactoryTransporters",
    load: () => import("@/pages/factory/transporters/FactoryTransporters"),
    factory: true,
  },
  { name: "FactoryWaste", load: () => import("@/pages/factory/waste/FactoryWaste"), factory: true },
  {
    name: "FactoryWorkerBonusesTab",
    load: () => import("@/pages/factory/workers-hub/FactoryWorkerBonusesTab"),
    factory: true,
  },
  {
    name: "LabelBannersSettings",
    load: () => import("@/pages/factory/label-banners-settings/LabelBannersSettings"),
    factory: true,
  },
  {
    name: "MergeBaleProducts",
    load: () => import("@/pages/factory/merge-bale-products/MergeBaleProducts"),
    factory: true,
  },
  {
    name: "ProductionRawStock",
    load: () => import("@/pages/factory/production-raw-stock/ProductionRawStock"),
    factory: true,
  },
  { name: "ProformaAddLine", load: () => import("@/pages/factory/proforma-add-line/ProformaAddLine"), factory: true },
  {
    name: "FactoryBaleProductAllMonths",
    load: () => import("@/pages/factory/bale-product-history/FactoryBaleProductAllMonths"),
    factory: true,
  },
  {
    name: "FactoryBaleProductMonthDetail",
    load: () => import("@/pages/factory/bale-product-history/FactoryBaleProductMonthDetail"),
    factory: true,
  },
  {
    name: "ContainerListView",
    load: () => import("@/pages/factory/factory-containers/ContainerListView"),
    factory: true,
  },
  {
    name: "DeductionsView",
    load: () => import("@/pages/factory/factoryadvancestab/components/DeductionsView"),
    factory: true,
  },
  {
    name: "PerWorkerView",
    load: () => import("@/pages/factory/factoryattendance/components/PerWorkerView"),
    factory: true,
  },
  { name: "BaleImport", load: () => import("@/pages/factory/factoryimport/components/BaleImport"), factory: true },
  {
    name: "OpeningStockImport",
    load: () => import("@/pages/factory/factoryimport/components/OpeningStockImport"),
    factory: true,
  },
  {
    name: "RawStockImport",
    load: () => import("@/pages/factory/factoryimport/components/RawStockImport"),
    factory: true,
  },
  {
    name: "SupplierImport",
    load: () => import("@/pages/factory/factoryimport/components/SupplierImport"),
    factory: true,
  },
  {
    name: "ProductComparisonCharts",
    load: () => import("@/pages/factory/productcomparison/ProductComparisonCharts"),
    factory: true,
  },
  { name: "POSContainerTracking", load: () => import("@/pages/pos/POSContainerTracking") },
  { name: "POSCustomers", load: () => import("@/pages/pos/POSCustomers") },
  { name: "PosTransferOrders", load: () => import("@/pages/pos/PosTransferOrders") },
  { name: "AgentDutyWhatsAppSection", load: () => import("@/pages/settings/AgentDutyWhatsAppSection") },
  { name: "CompaniesTab", load: () => import("@/pages/settings/CompaniesTab") },
  { name: "ContainersWhatsAppSection", load: () => import("@/pages/settings/ContainersWhatsAppSection") },
  { name: "ExportAccountsSection", load: () => import("@/pages/settings/ExportAccountsSection") },
  { name: "PosWhatsAppSection", load: () => import("@/pages/settings/PosWhatsAppSection") },
  { name: "PriceGroupsTab", load: () => import("@/pages/settings/PriceGroupsTab") },
  { name: "WhatsAppExportSection", load: () => import("@/pages/settings/WhatsAppExportSection") },
  {
    name: "BulkMergeStockItemsCard",
    load: () => import("@/pages/settings/datatoolstab/components/BulkMergeStockItemsCard"),
  },
  { name: "SpReports", load: () => import("@/pages/sp/SpReports") },
  { name: "SpSetupPanel", load: () => import("@/pages/sp/SpSetupPanel") },
  { name: "StockAdjustmentForm", load: () => import("@/pages/vouchers/StockAdjustmentForm") },
  { name: "StockTransferForm", load: () => import("@/pages/vouchers/StockTransferForm") },
  { name: "StockTransferOrder", load: () => import("@/pages/stock-transfer-order/StockTransferOrder") },
  { name: "StockItems", load: () => import("@/pages/stock-hub/StockItems") },
  { name: "StockOTW", load: () => import("@/pages/stockotw/StockOTW") },
  { name: "ImportStockItems", load: () => import("@/pages/ImportStockItems") },
  { name: "AccountsLegacy", load: () => import("@/pages/accounts/AccountsLegacy") },
  { name: "SalesReportDetail", load: () => import("@/pages/salesreportdetail/SalesReportDetail") },
  { name: "SpreadsheetEditor", load: () => import("@/pages/spreadsheet-editor/SpreadsheetEditor") },
  { name: "FactorySuppliers", load: () => import("@/pages/factory/factory-suppliers/FactorySuppliers"), factory: true },
  {
    name: "FactoryPendingInvoiceVerify",
    load: () => import("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerify"),
    factory: true,
  },
  {
    name: "FactoryLocationInventory",
    load: () => import("@/pages/factory/factorylocationinventory/FactoryLocationInventory"),
    factory: true,
  },
  { name: "GroundScan", load: () => import("@/pages/factory/bale-stock-entry/GroundScan"), factory: true },
  {
    name: "FactoryStatusBuilder",
    load: () => import("@/pages/factory/dailyproductionreport/FactoryStatusBuilder"),
    factory: true,
  },
  { name: "FactoryProformas", load: () => import("@/pages/factory/factory-proformas/FactoryProformas"), factory: true },
  { name: "FactorySettings", load: () => import("@/pages/factory/factorysettings/FactorySettings"), factory: true },
  { name: "WipersReEntry", load: () => import("@/pages/factory/wipersreentry/WipersReEntry"), factory: true },
  { name: "BaleProducts", load: () => import("@/pages/baleproducts/BaleProducts") },
  {
    name: "FactoryInvoiceCreate",
    load: () => import("@/pages/factory/invoice-create/FactoryInvoiceCreate"),
    factory: true,
  },
  {
    name: "FactoryContainerLoadingScan",
    load: () => import("@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan"),
    factory: true,
  },
  {
    name: "FactoryShippingContainers",
    load: () => import("@/pages/factory/dailyproductionreport/FactoryShippingContainers"),
    factory: true,
    seedRoutes: { "/whatsapp-preview": () => ({ files: [], defaultMessage: "" }) },
  },
  {
    name: "FactoryInvoices",
    load: () => import("@/pages/factory/factoryinvoices/FactoryInvoices"),
    factory: true,
    // The loading-agent endpoint returns names, unlike the generic object-record fixture.
    seedRoutes: { "/api/factory/loading-agents": () => ["Agent A", "Agent B"] },
  },
  { name: "WasteDispatch", load: () => import("@/pages/factory/wastedispatch/WasteDispatch"), factory: true },
  { name: "StockEntryTab", load: () => import("@/pages/factory/bale-stock-entry/StockEntryTab"), factory: true },
  { name: "POSPriceList", load: () => import("@/pages/pos/POSPriceList") },
  { name: "POSImport", load: () => import("@/pages/pos/POSImport") },
  { name: "ContainerVerification", load: () => import("@/pages/containerverification/ContainerVerification") },
  { name: "SupplierProformas", load: () => import("@/pages/supplier-proformas/SupplierProformas") },
  { name: "DataToolsTab", load: () => import("@/pages/settings/DataToolsTab") },
  { name: "CombinedInventory", load: () => import("@/pages/stockotw/CombinedInventory") },
  { name: "Agents", load: () => import("@/pages/agents/Agents") },
  { name: "FactoryInsurance", load: () => import("@/pages/factory/payroll-hub/FactoryInsurance"), factory: true },
  {
    name: "FactoryReprintLabels",
    load: () => import("@/pages/factory/reprint-labels/FactoryReprintLabels"),
    factory: true,
  },
];

describe("wave 4 page interaction sweep", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalPrint = window.print;
  const originalOpen = window.open;
  const originalAnchorClick = HTMLAnchorElement.prototype.click;
  const uncaught: string[] = [];
  const onWindowError = (event: ErrorEvent) => {
    uncaught.push(String(event.error?.message ?? event.message));
    event.preventDefault();
  };

  beforeAll(() => {
    URL.createObjectURL = () => "blob:sweep";
    URL.revokeObjectURL = () => undefined;
    window.print = () => undefined;
    window.open = (() => null) as typeof window.open;
    HTMLAnchorElement.prototype.click = () => undefined;
    window.addEventListener("error", onWindowError);
  });

  afterAll(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    window.print = originalPrint;
    window.open = originalOpen;
    HTMLAnchorElement.prototype.click = originalAnchorClick;
    window.removeEventListener("error", onWindowError);
  });

  beforeEach(() => {
    resetPageState();
    stubSeededFetch();
    uncaught.length = 0;
  });

  for (const { name, load, factory, seedRoutes } of PAGES) {
    it(`${name} survives pressing each of its buttons`, async () => {
      if (seedRoutes) stubSeededFetch(seedRoutes);
      if (factory) {
        pageState.companyType = "factory";
        pageState.appMode = "factory";
      }
      const module = await load();
      const Component = (module.default ??
        module[name] ??
        Object.values(module).find((value) => typeof value === "function")) as React.ComponentType;

      const view = renderWithProviders(<Component />);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 200));
      });

      // Buttons rendered `asChild` over an anchor (e.g. download links) keep their
      // button-* test id on the <a>, so the sweep presses those too.
      const buttonIds = Array.from(document.querySelectorAll('button[data-testid], a[data-testid^="button-"]'))
        .map((button) => defined(button.getAttribute("data-testid"), "button.getAttribute('data-testid')"))
        .slice(0, MAX_BUTTONS);
      let pressed = 0;
      for (const id of buttonIds) {
        const button = document.querySelector<HTMLButtonElement | HTMLAnchorElement>(`[data-testid="${id}"]`);
        if (!button || (button instanceof HTMLButtonElement && button.disabled)) continue;
        try {
          await act(async () => {
            fireEvent.click(button);
            await new Promise((resolve) => setTimeout(resolve, 20));
          });
        } catch (error) {
          throw new Error(`${name}: clicking ${id} failed: ${String(error)}`, { cause: error });
        }
        pressed += 1;
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      }

      if (name === "POSCustomers") {
        // This generic fixture has no authorized user. Customer creation must
        // stay hidden, while the always-visible search control still renders.
        expect(document.querySelector('[data-testid="input-search-customers"]')).not.toBeNull();
        expect(document.querySelector('[data-testid="button-create-customer"]')).toBeNull();
      } else {
        expect(pressed).toBeGreaterThan(0);
      }
      expect(uncaught).toEqual([]);
      view.unmount();
    });
  }
});
