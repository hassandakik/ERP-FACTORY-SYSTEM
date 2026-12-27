/**
 * Factory screens read through selected-company query keys: rendered under
 * company 77 with the shared page harness, every query a screen puts in the
 * cache for its company data endpoints carries 77 right after the URL (the
 * URL-first prefix kept, so prefix invalidation still works), so another
 * company's cached rows can never answer it. Tabs and costs stay hidden until
 * the Factory access answer names the selected company.
 */
import React from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { queryClient } from "@/lib/queryClient";
import { renderPage } from "./pageHarness";
import { factoryFullAccess } from "./pageMocks";

const COMPANY = 77;

const SCREENS: Array<{ name: string; load: () => Promise<{ default: React.ComponentType }>; urls: string[] }> = [
  {
    name: "FactoryTransporters",
    load: () => import("@/pages/factory/transporters/FactoryTransporters"),
    urls: ["/api/factory/transporters"],
  },
  {
    name: "FactoryAttendance",
    load: () => import("@/pages/factory/workers-hub/FactoryAttendance"),
    urls: ["/api/factory/attendance"],
  },
  {
    name: "FactoryWorkers",
    load: () => import("@/pages/factory/workers-hub/FactoryWorkers"),
    urls: [
      "/api/factory/workers/amount-due",
      "/api/factory/cash-accounts",
      "/api/factory/worker-categories",
      "/api/factory/workers/document-counts",
    ],
  },
  {
    name: "FactoryWorkerBonusesTab",
    load: () => import("@/pages/factory/workers-hub/FactoryWorkerBonusesTab"),
    urls: ["/api/factory/worker-bonuses"],
  },
  {
    name: "FactoryInvoicing",
    load: () => import("@/pages/factory/FactoryInvoicing"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryLoadingsHub",
    load: () => import("@/pages/factory/FactoryLoadingsHub"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryDaybook",
    load: () => import("@/pages/factory/daybook/FactoryDaybook"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryAdvancesTab",
    load: () => import("@/pages/factory/workers-hub/FactoryAdvancesTab"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryWorkersHub",
    load: () => import("@/pages/factory/workers-hub/FactoryWorkersHub"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryProductionTargets",
    load: () => import("@/pages/factory/bale-stock-entry/FactoryProductionTargets"),
    urls: ["/api/factory/my-access"],
  },
  { name: "FactoryAlerts", load: () => import("@/pages/factory/FactoryAlerts"), urls: ["/api/factory/alerts"] },
  { name: "FactoryWaste", load: () => import("@/pages/factory/waste/FactoryWaste"), urls: ["/api/factory/waste"] },
  {
    name: "FactoryPriceList",
    load: () => import("@/pages/factory/price-list/FactoryPriceList"),
    urls: ["/api/factory/bale-products", "/api/factory/categories"],
  },
  {
    name: "CustomerLogosSettings",
    load: () => import("@/pages/factory/CustomerLogosSettings"),
    urls: ["/api/factory/customers"],
  },
  {
    name: "FactoryContacts",
    load: () => import("@/pages/factory/contacts/FactoryContacts"),
    urls: ["/api/factory/contacts"],
  },
  {
    name: "FactoryCustomers",
    load: () => import("@/pages/factory/factorycustomers/FactoryCustomers"),
    urls: ["/api/factory/customers"],
  },
  {
    name: "ProductionSummary",
    load: () => import("@/pages/factory/production-summary/ProductionSummary"),
    urls: ["/api/factory/bales", "/api/factory/raw-stock"],
  },
  {
    name: "StockEntryHistory",
    load: () => import("@/pages/stockentryhistory/StockEntryHistory"),
    urls: ["/api/factory/my-access", "/api/factory/bales/stock-entry-history"],
  },
  {
    name: "BaleProducts",
    load: () => import("@/pages/baleproducts/BaleProducts"),
    urls: ["/api/factory/my-access", "/api/factory/bale-products", "/api/factory/categories"],
  },
  {
    name: "FactoryInvoiceCreate",
    load: () => import("@/pages/factory/invoice-create/FactoryInvoiceCreate"),
    urls: ["/api/factory/customer-orders"],
  },
  {
    name: "FactoryLocationInventory",
    load: () => import("@/pages/factory/factory-location-inventory/FactoryLocationInventory"),
    urls: ["/api/factory/label-design-colors", "/api/factory/bale-products", "/api/factory/customers"],
  },
  {
    name: "FactorySettings",
    load: () => import("@/pages/factory/factorysettings/FactorySettings"),
    urls: ["/api/factory/settings?scope=attendance", "/api/factory/weekly-report-wa-settings"],
  },
  {
    name: "FactoryPOS",
    load: () => import("@/pages/factory/factorypos/FactoryPOS"),
    urls: ["/api/factory/customers", "/api/factory/pos/sales"],
  },
  {
    name: "FactoryBalesHub",
    load: () => import("@/pages/factory/bales-hub/FactoryBalesHub"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryPayrollHub",
    load: () => import("@/pages/factory/payroll-hub/FactoryPayrollHub"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryEmployeesHub",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeesHub"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactorySupplierHub",
    load: () => import("@/pages/factory/supplier-hub/FactorySupplierHub"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryPartiesHub",
    load: () => import("@/pages/factory/FactoryPartiesHub"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryProductionIntelHub",
    load: () => import("@/pages/factory/production-intel-hub/FactoryProductionIntelHub"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryImport",
    load: () => import("@/pages/factory/factoryimport/FactoryImport"),
    urls: ["/api/factory/my-access"],
  },
  { name: "FactoryKpis", load: () => import("@/pages/factory/kpis/FactoryKpis"), urls: ["/api/factory/my-access"] },
  {
    name: "FactoryInvoices",
    load: () => import("@/pages/factory/factoryinvoices/FactoryInvoices"),
    urls: ["/api/factory/customers", "/api/factory/customer-orders?includeTripExtras=1"],
  },
  {
    name: "FactoryPendingInvoices",
    load: () => import("@/pages/factory/pending-invoices/FactoryPendingInvoices"),
    urls: [],
  },
  {
    name: "FactoryCustomerStatement",
    load: () => import("@/pages/factory/factorycustomerstatement/FactoryCustomerStatement"),
    urls: ["/api/factory/customers"],
  },
  {
    name: "FactorySheetsAndSacks",
    load: () => import("@/pages/factory/factorysheetsandsacks/FactorySheetsAndSacks"),
    urls: ["/api/factory/sheets-sacks", "/api/factory/my-access"],
  },
  {
    name: "FactoryDashboard",
    load: () => import("@/pages/factory/dashboard/FactoryDashboard"),
    urls: ["/api/factory/dashboard"],
  },
  {
    name: "FactoryEmployeePayrollTab",
    load: () => import("@/pages/factory/payroll-hub/FactoryEmployeePayrollTab"),
    urls: ["/api/factory/employees"],
  },
  {
    name: "BaleStockEntry",
    load: () => import("@/pages/factory/bale-stock-entry/BaleStockEntry"),
    urls: ["/api/factory/my-access"],
  },
  {
    name: "FactoryBaleRelabeling",
    load: () => import("@/pages/factory/factorybalerelabeling/FactoryBaleRelabeling"),
    urls: ["/api/factory/my-access"],
  },
];

afterEach(() => cleanup());

describe("Factory screens read through selected-company query keys", () => {
  it.each(SCREENS)("$name", async ({ load, urls }) => {
    const { default: Screen } = await load();
    renderPage(<Screen />, {
      company: { id: COMPANY, companyType: "factory" },
      appMode: "factory",
      axe: {
        disableRules: ["region", "landmark-one-main", "page-has-heading-one"],
        reason: "screens render outside the app shell",
      },
    });
    const keysFor = (url: string) =>
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey)
        .filter((key) => key[0] === url);
    await waitFor(() => {
      for (const url of urls) expect(keysFor(url), url).not.toHaveLength(0);
    });
    for (const url of urls) {
      for (const key of keysFor(url)) expect(key[1], JSON.stringify(key)).toBe(COMPANY);
    }
    // Every other Factory read the screen caches is company keyed too.
    const factoryKeys = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey)
      .filter((key) => typeof key[0] === "string" && key[0].startsWith("/api/factory/"));
    for (const key of factoryKeys) expect(key, JSON.stringify(key)).toContain(COMPANY);
  });
});

const access = (companyId: number) => ({ ...factoryFullAccess(), companyId, companyName: `Company ${companyId}` });
const AXE = {
  disableRules: ["region", "landmark-one-main", "page-has-heading-one"],
  reason: "screens render outside the app shell",
};
const tabsShown = async (Screen: React.ComponentType, companyId: number) => {
  const page = renderPage(<Screen />, {
    company: { id: COMPANY, companyType: "factory" },
    factoryAccess: access(companyId),
    appMode: "factory",
    axe: AXE,
  });
  await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
  // Let the access answer settle into the screen before counting.
  await new Promise((resolve) => setTimeout(resolve, 50));
  const count = screen.queryAllByRole("tab").length;
  cleanup();
  return count;
};

describe("Factory hubs wait for access that names the selected company", () => {
  it.each([
    ["FactoryInvoicing", () => import("@/pages/factory/FactoryInvoicing")],
    ["FactoryLoadingsHub", () => import("@/pages/factory/FactoryLoadingsHub")],
    ["FactoryDaybook", () => import("@/pages/factory/daybook/FactoryDaybook")],
    ["FactoryAdvancesTab", () => import("@/pages/factory/workers-hub/FactoryAdvancesTab")],
    ["FactoryWorkersHub", () => import("@/pages/factory/workers-hub/FactoryWorkersHub")],
  ] as const)("%s", async (_name, load) => {
    const { default: Screen } = await load();
    expect(await tabsShown(Screen, 999)).toBe(0);
    await waitFor(async () => expect(await tabsShown(Screen, COMPANY)).toBeGreaterThan(0));
  });

  it("offers Sheets & Sacks editing only with access that names the selected company", async () => {
    const { default: FactorySheetsAndSacks } =
      await import("@/pages/factory/factorysheetsandsacks/FactorySheetsAndSacks");
    const render = (companyId: number) =>
      renderPage(<FactorySheetsAndSacks />, {
        company: { id: COMPANY, companyType: "factory" },
        factoryAccess: access(companyId),
        appMode: "factory",
        axe: AXE,
      });
    render(COMPANY);
    expect(await screen.findByTestId("button-add-item")).toBeInTheDocument();
    cleanup();

    const page = render(999);
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId("button-add-item")).not.toBeInTheDocument();
  });

  it("keeps bale product selling prices hidden until same-company access is known", async () => {
    const { default: BaleProducts } = await import("@/pages/baleproducts/BaleProducts");
    const render = (companyId: number) =>
      renderPage(<BaleProducts />, {
        company: { id: COMPANY, companyType: "factory" },
        factoryAccess: access(companyId),
        appMode: "factory",
        axe: AXE,
      });
    let page = render(COMPANY);
    expect(await screen.findByTestId("button-filters-dropdown")).toBeInTheDocument();
    cleanup();

    page = render(999);
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId("button-filters-dropdown")).not.toBeInTheDocument();
  });
});

describe("Factory waste edits refresh the company-scoped list they change", () => {
  it("refetches the shown waste range after a delete", async () => {
    const { default: FactoryWaste } = await import("@/pages/factory/waste/FactoryWaste");
    const page = renderPage(<FactoryWaste />, {
      company: { id: COMPANY, companyType: "factory" },
      factoryAccess: access(COMPANY),
      appMode: "factory",
      axe: AXE,
      api: (api) => {
        api.get("/api/factory/waste", [
          {
            id: 4,
            date: "2026-11-02",
            kgWaste: 12.5,
            wasteType: "dust",
            reason: "Sweepings",
            mixBatchId: null,
            supplierId: null,
            containerId: null,
          },
        ]);
        api.delete("/api/factory/waste/4", { ok: true });
      },
    });
    await page.user.click(await screen.findByTestId("button-delete-waste-4"));
    const listReads = page.api.callsTo("GET", "/api/factory/waste").length;
    await page.user.click(await screen.findByTestId("button-confirm-delete-waste"));
    await waitFor(() => expect(page.api.callsTo("DELETE", "/api/factory/waste/4")).toHaveLength(1));
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/waste").length).toBeGreaterThan(listReads));
    const wasteKeys = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey)
      .filter((key) => key[0] === "/api/factory/waste");
    for (const key of wasteKeys) expect(key[1]).toBe(COMPANY);
  });
});
