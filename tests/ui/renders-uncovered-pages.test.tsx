/**
 * The biggest untested pages mount and show the control they exist for.
 *
 * `renders.test.tsx` does this for thirteen pages and explains why it is worth
 * doing: there is no route manifest for React, so a page that mounts is the
 * only cheap proof that a split, a renamed export, or a moved provider did not
 * break the component graph. Every page below was at zero measured coverage —
 * not partially tested, never imported by anything — while carrying between
 * 200 and 800 lines each, including the two stock-document forms through which
 * inventory is actually adjusted and transferred.
 *
 * Each case asserts a landmark that is specific to the page's purpose rather
 * than a generic page title: the destination selector on a transfer form, the
 * scan input on a ground scan, the adjustment location on an adjustment form.
 * A page that mounted but rendered its error state would satisfy "something
 * rendered" and fails here.
 *
 * The mocks mirror renders.test.tsx exactly — the same deterministic contexts
 * and the same intercepted fetch — so no test in this file reaches a database.
 */
import React from "react";
import { screen } from "@testing-library/react";
import { renderWithProviders, stubFetch } from "./helpers";

beforeAll(() => stubFetch());

vi.mock("wouter", () => ({
  useLocation: () => ["/", vi.fn()],
  useRoute: () => [false, {}],
  useSearch: () => "",
  useParams: () => ({}),
  Link: ({ children, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...p}>{children}</a>,
  Route: ({ component: C }: { component?: React.ComponentType }) => (C ? <C /> : null),
  Switch: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  Redirect: () => null,
}));

vi.mock("@/contexts/AppModeContext", () => ({
  useAppMode: () => "erp",
  useModePrefix: () => "",
  AppModeProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  getModePrefix: () => "",
}));

vi.mock("@/contexts/CompanyContext", () => ({
  useOptionalCompany: () => null,
  useCompany: () => ({
    selectedCompany: { id: 1, name: "Test Co", code: "TC", active: true, companyType: "erp" as const },
    companies: [],
    isLoading: false,
    selectCompany: vi.fn(),
  }),
  CompanyProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/CurrencyContext", () => ({
  useCurrencyContext: () => ({
    selectedCurrency: "USD",
    exchangeRate: 1,
    isLoadingRate: false,
    isLoadingCompany: false,
    baseCurrency: "USD",
    displayCurrency: "USD",
    isMultiCurrency: false,
    formatAmount: (v: unknown) => `$${Number(v ?? 0).toFixed(2)}`,
    formatAmountRaw: (v: unknown) => `$${Number(v ?? 0).toFixed(2)}`,
    formatCashAmount: (v: unknown) => `$${Number(v ?? 0).toFixed(2)}`,
    convertToDisplay: (v: number) => v,
    convertToUSD: (v: number) => v,
    setCurrency: vi.fn(),
    toggleCurrency: vi.fn(),
  }),
}));

vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({
    dateFormat: "MM/DD/YYYY",
    setDateFormat: vi.fn(),
    formatDisplayDate: (d: unknown) => String(d),
    formatShortDate: (d: unknown) => String(d),
    formatDisplayTime: (d: unknown) => String(d),
    formatDisplayDateTime: (d: unknown) => String(d),
    isLoading: false,
    isPending: false,
  }),
}));

vi.mock("@/contexts/ConnectivityContext", () => ({
  useConnectivity: () => ({
    status: "online",
    isOnline: true,
    isSyncing: false,
    lastSyncedAt: null,
    pendingCount: 0,
    failedCount: 0,
    conflictCount: 0,
    triggerSync: vi.fn(),
    refreshCounts: vi.fn(),
  }),
}));

vi.mock("@/contexts/LocationContext", () => ({
  useLocation: () => ({ selectedLocation: null, setSelectedLocation: vi.fn() }),
  LocationProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/CursorNavContext", () => ({
  useCursorNav: () => ({ register: vi.fn(), unregister: vi.fn(), config: {} }),
  CursorNavProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

/**
 * page → the control that only that page has.
 *
 * Deliberately not `text-page-title`: half these pages render one, and a
 * landmark shared by every page proves only that PageHeader still works.
 */
const PAGES: Array<{ name: string; load: () => Promise<Record<string, unknown>>; landmark: string }> = [
  // Stock documents. These two forms are how inventory is adjusted and moved
  // between locations, and neither had been imported by any test.
  {
    name: "StockAdjustmentForm",
    load: () => import("@/pages/vouchers/StockAdjustmentForm"),
    landmark: "select-adjustment-location",
  },
  {
    name: "StockTransferForm",
    load: () => import("@/pages/vouchers/StockTransferForm"),
    landmark: "select-destination-location",
  },
  {
    name: "StockTransferOrder",
    load: () => import("@/pages/stock-transfer-order/StockTransferOrder"),
    landmark: "select-destination",
  },
  {
    name: "StockEntryHistory",
    load: () => import("@/pages/stockentryhistory/StockEntryHistory"),
    landmark: "input-search",
  },
  { name: "StockItems", load: () => import("@/pages/stock-hub/StockItems"), landmark: "button-add-item" },
  { name: "StockOTW", load: () => import("@/pages/stockotw/StockOTW"), landmark: "button-export-excel" },
  { name: "ImportStockItems", load: () => import("@/pages/ImportStockItems"), landmark: "button-back" },

  // Accounting and reporting.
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
  },

  // Factory.
  {
    name: "FactorySuppliers",
    load: () => import("@/pages/factory/factory-suppliers/FactorySuppliers"),
    landmark: "select-supplier-filter",
  },
  {
    name: "FactoryPendingInvoiceVerify",
    load: () => import("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerify"),
    landmark: "text-total-loaded-bales",
  },
  {
    name: "FactoryLocationInventory",
    load: () => import("@/pages/factory/factorylocationinventory/FactoryLocationInventory"),
    landmark: "button-export-all-locations",
  },
  {
    name: "GroundScan",
    load: () => import("@/pages/factory/bale-stock-entry/GroundScan"),
    landmark: "input-ground-scan",
  },
  {
    name: "BalesHistory",
    load: () => import("@/pages/factory/baleshistory/BalesHistory"),
    landmark: "button-export-stock-register",
  },
  {
    name: "FactoryStatusBuilder",
    load: () => import("@/pages/factory/dailyproductionreport/FactoryStatusBuilder"),
    landmark: "sb-button-export-excel",
  },
  {
    name: "FactoryProformas",
    load: () => import("@/pages/factory/factory-proformas/FactoryProformas"),
    landmark: "select-customer",
  },
  {
    name: "FactorySettings",
    load: () => import("@/pages/factory/factorysettings/FactorySettings"),
    landmark: "button-enable-all",
  },
  {
    name: "WipersReEntry",
    load: () => import("@/pages/factory/wipersreentry/WipersReEntry"),
    landmark: "tab-wipers-re-entry",
  },
  { name: "BaleProducts", load: () => import("@/pages/baleproducts/BaleProducts"), landmark: "button-create-product" },
  {
    name: "FactoryInvoiceCreate",
    load: () => import("@/pages/factory/invoice-create/FactoryInvoiceCreate"),
    landmark: "badge-bale-count",
  },
  {
    name: "FactoryContainerLoadingScan",
    load: () => import("@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan"),
    landmark: "button-start-loading",
  },
  {
    name: "FactoryShippingContainers",
    load: () => import("@/pages/factory/dailyproductionreport/FactoryShippingContainers"),
    landmark: "input-search",
  },
  {
    name: "FactoryInvoices",
    load: () => import("@/pages/factory/factoryinvoices/FactoryInvoices"),
    landmark: "filter-tabs",
  },
  {
    name: "WasteDispatch",
    load: () => import("@/pages/factory/wastedispatch/WasteDispatch"),
    landmark: "input-scan-ref",
  },
  {
    name: "StockEntryTab",
    load: () => import("@/pages/factory/bale-stock-entry/StockEntryTab"),
    landmark: "input-scan-product",
  },

  // POS and containers.
  { name: "POSPriceList", load: () => import("@/pages/pos/POSPriceList"), landmark: "button-mobile-location-all" },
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

  // Settings tabs. DataToolsTab in particular exposes stock import, cost-price
  // repair and silent transfer — three controls that write.
  {
    name: "DataToolsTab",
    load: () => import("@/pages/settings/DataToolsTab"),
    landmark: "button-open-stock-import",
  },
  { name: "FileStorageTab", load: () => import("@/pages/settings/FileStorageTab"), landmark: "button-upload-file" },

  // ERP listings and dashboards.
  {
    name: "CombinedInventory",
    load: () => import("@/pages/stockotw/CombinedInventory"),
    landmark: "button-refresh-inventory",
  },
  { name: "Agents", load: () => import("@/pages/agents/Agents"), landmark: "button-add-agent" },
  { name: "Suppliers", load: () => import("@/pages/suppliers/Suppliers"), landmark: "text-active-suppliers" },
  {
    name: "FactoryInsurance",
    load: () => import("@/pages/factory/payroll-hub/FactoryInsurance"),
    landmark: "button-add-member",
  },
  {
    name: "FactoryReprintLabels",
    load: () => import("@/pages/factory/reprint-labels/FactoryReprintLabels"),
    landmark: "button-label-print-settings",
  },
];

describe("previously unmounted pages", () => {
  for (const { name, load, landmark } of PAGES) {
    it(`${name} mounts and renders ${landmark}`, async () => {
      const module = await load();
      const Component = (module.default ?? module[name]) as React.ComponentType;
      expect(Component, `${name} must export a component`).toBeTypeOf("function");

      renderWithProviders(
        <Component />,
        name === "WipersReEntry"
          ? {
              seedQueries: [
                [
                  ["/api/factory/my-access", 1],
                  {
                    companyId: 1,
                    hasFactoryAccess: true,
                    fullAccess: true,
                    hiddenCostFields: [],
                  },
                ],
              ],
            }
          : undefined
      );
      expect(await screen.findByTestId(landmark)).toBeInTheDocument();
    });
  }
});
