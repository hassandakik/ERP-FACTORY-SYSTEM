import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import AccountsLegacy from "@/pages/accounts/AccountsLegacy";
import FactoryBalesHub from "@/pages/factory/bales-hub/FactoryBalesHub";
import FactoryDaybook from "@/pages/factory/daybook/FactoryDaybook";
import FactoryImport from "@/pages/factory/factoryimport/FactoryImport";
import FactoryPartiesHub from "@/pages/factory/FactoryPartiesHub";
import FactoryPayrollHub from "@/pages/factory/payroll-hub/FactoryPayrollHub";
import FactoryProductionIntelHub from "@/pages/factory/production-intel-hub/FactoryProductionIntelHub";
import FactorySupplierHub from "@/pages/factory/supplier-hub/FactorySupplierHub";
import { factoryFullAccess, pageState, resetPageState, stubFetchRoutes } from "./pageMocks";

const company = vi.hoisted(() => ({ id: 1 as number | undefined }));

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);
vi.mock("@/contexts/CompanyContext", async () => {
  const { companyMock } = await import("./pageMocks");
  return {
    ...companyMock,
    useCompany: () => {
      const context = companyMock.useCompany();
      return {
        ...context,
        selectedCompany: company.id === undefined ? null : { ...context.selectedCompany, id: company.id },
      };
    },
  };
});

function ProtectedPanel() {
  return <div data-testid="protected-factory-panel" />;
}

vi.mock("@/pages/factory/factorycustomers/FactoryCustomers", () => ({ default: ProtectedPanel }));
vi.mock("@/pages/factory/factory-suppliers/FactorySuppliers", () => ({ default: ProtectedPanel }));
vi.mock("@/pages/factory/payroll-hub/FactoryInsurance", () => ({ default: ProtectedPanel }));
vi.mock("@/pages/factory/supplier-statement/FactorySupplierStatement", () => ({ default: ProtectedPanel }));
vi.mock("@/pages/factory/waste/FactoryWaste", () => ({ default: ProtectedPanel }));
vi.mock("@/pages/barcodelookup/BarcodeLookup", () => ({ default: ProtectedPanel }));
vi.mock("@/pages/factory/factoryimport/components/SupplierImport", () => ({ SupplierImport: ProtectedPanel }));
vi.mock("@/pages/factory/daybook/FactoryDaybookFilters", () => ({ FactoryDaybookFilters: () => null }));
vi.mock("@/pages/factory/daybook/FactoryDaybookTable", () => ({ FactoryDaybookTable: ProtectedPanel }));
vi.mock("@/pages/factory/daybook/FactoryDaybookDialogs", () => ({ FactoryDaybookDialogs: () => null }));
vi.mock("@/pages/factory/daybook/useFactoryDaybookModel", () => ({
  useFactoryDaybookModel: () => ({
    filteredEntries: [],
    AdminDialog: <div data-testid="protected-daybook-admin" />,
  }),
}));
const ACCESS_URL = "/api/factory/my-access";

function renderPage(Page: React.ComponentType, loadAccess: (companyId: number) => Promise<FactoryMyAccess>) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: ({ queryKey }) => (queryKey[0] === ACCESS_URL ? loadAccess(Number(queryKey[1])) : {}),
      },
    },
  });
  client.setQueryData(["/api/auth/me"], { id: "test-user", role: "Developer" });
  client.setQueryData([ACCESS_URL], factoryFullAccess());

  function Workspace() {
    return (
      <QueryClientProvider client={client}>
        <ApplicationLanguageProvider>
          <Page />
        </ApplicationLanguageProvider>
      </QueryClientProvider>
    );
  }

  const view = render(<Workspace />);
  return { client, rerender: () => view.rerender(<Workspace />) };
}

function openUrl(path: string) {
  pageState.location = path.split(/[?#]/)[0];
  window.history.replaceState({}, "", path);
}

function currentUrl() {
  return window.location.pathname + window.location.search + window.location.hash;
}

function deferredAccess() {
  let resolve!: (value: FactoryMyAccess) => void;
  let reject!: (reason: Error) => void;
  const response = new Promise<FactoryMyAccess>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { response, resolve, reject };
}

function expectProtectedContentHidden() {
  expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  expect(screen.queryByTestId("protected-factory-panel")).not.toBeInTheDocument();
  expect(screen.queryByTestId("protected-daybook-admin")).not.toBeInTheDocument();
}

const hubs = [
  {
    name: "Parties",
    Page: FactoryPartiesHub,
    url: "/factory/parties?section=suppliers&tab=child",
    tab: "Suppliers",
  },
  {
    name: "Daybook",
    Page: FactoryDaybook,
    url: "/factory/daybook?tab=transactions&entry=23",
    tab: "Transactions",
    permittedUrl: "/factory/daybook?entry=23",
  },
  {
    name: "Payroll",
    Page: FactoryPayrollHub,
    url: "/factory/payroll-hub?section=insurance&mode=child",
    tab: "Insurance",
  },
  {
    name: "Supplier Intel",
    Page: FactorySupplierHub,
    url: "/factory/intelligence/supplier-hub#statement",
    tab: "Supplier Statement",
    permittedUrl: "/factory/intelligence/supplier-hub?section=statement",
  },
  {
    name: "Production Intel",
    Page: FactoryProductionIntelHub,
    url: "/factory/intelligence/production-hub?section=waste",
    tab: "Waste Tracking",
  },
  { name: "Bales", Page: FactoryBalesHub, url: "/factory/bales-hub?tab=barcode", tab: "Barcode Lookup" },
  {
    name: "Import",
    Page: FactoryImport,
    url: "/factory/import",
    tab: "Supplier Balances",
    permittedUrl: "/factory/import?tab=suppliers",
  },
];

beforeEach(() => {
  resetPageState();
  pageState.companyType = "factory";
  pageState.appMode = "factory";
  company.id = 1;
});

afterEach(() => {
  openUrl("/");
});

describe.each(hubs)("$name access state", ({ Page, url, tab, permittedUrl = url }) => {
  it("keeps the requested URL through pending and failed access, then opens the permitted tab after retry", async () => {
    openUrl(url);
    const pending = deferredAccess();
    const retry = deferredAccess();
    const loadAccess = vi
      .fn<(companyId: number) => Promise<FactoryMyAccess>>()
      .mockReturnValueOnce(pending.response)
      .mockReturnValueOnce(retry.response);
    renderPage(Page, loadAccess);

    expect(screen.getByRole("heading", { name: "Loading Factory access" })).toBeInTheDocument();
    expect(screen.queryByTestId("restricted-tabs-state")).not.toBeInTheDocument();
    expectProtectedContentHidden();
    expect(currentUrl()).toBe(url);

    await act(async () => pending.reject(new Error("Request failed")));
    expect(await screen.findByRole("alert")).toHaveTextContent("Factory access could not be loaded");
    expect(screen.queryByTestId("restricted-tabs-state")).not.toBeInTheDocument();
    expectProtectedContentHidden();
    expect(currentUrl()).toBe(url);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(loadAccess.mock.calls).toEqual([[1], [1]]);
    expectProtectedContentHidden();
    expect(currentUrl()).toBe(url);

    await act(async () => retry.resolve(factoryFullAccess()));
    expect(await screen.findByRole("tab", { name: tab, selected: true })).toBeInTheDocument();
    expect(await screen.findByTestId("protected-factory-panel")).toBeInTheDocument();
    expect(currentUrl()).toBe(permittedUrl);
  });

  it("shows the shared restriction state after the current company denies Factory access", async () => {
    openUrl(url);
    renderPage(Page, async () => ({ ...factoryFullAccess(), hasFactoryAccess: false }));

    expect(await screen.findByTestId("restricted-tabs-state")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expectProtectedContentHidden();
  });
});

it("shows restriction when Factory access succeeds with both Parties tabs hidden", async () => {
  openUrl("/factory/parties?section=suppliers&tab=child");
  renderPage(FactoryPartiesHub, async () => ({
    ...factoryFullAccess(),
    hiddenCostFields: ["hide_tab_parties_customers", "hide_tab_parties_suppliers"],
  }));

  expect(await screen.findByTestId("restricted-tabs-state")).toBeInTheDocument();
  expectProtectedContentHidden();
  expect(currentUrl()).toBe("/factory/parties?tab=child");
});

it("removes old-company tabs during a company switch and rejects an access response for the wrong company", async () => {
  openUrl("/factory/parties?section=suppliers&tab=child");
  const newCompanyAccess = deferredAccess();
  const loadAccess = vi.fn((companyId: number) =>
    companyId === 1 ? Promise.resolve(factoryFullAccess()) : newCompanyAccess.response
  );
  const view = renderPage(FactoryPartiesHub, loadAccess);

  expect(await screen.findByRole("tab", { name: "Suppliers", selected: true })).toBeInTheDocument();
  company.id = 2;
  view.rerender();

  expect(screen.getByRole("heading", { name: "Loading Factory access" })).toBeInTheDocument();
  expectProtectedContentHidden();
  expect(currentUrl()).toBe("/factory/parties?section=suppliers&tab=child");

  await act(async () => newCompanyAccess.resolve(factoryFullAccess()));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expectProtectedContentHidden();
  expect(currentUrl()).toBe("/factory/parties?section=suppliers&tab=child");

  loadAccess.mockResolvedValueOnce({
    ...factoryFullAccess(),
    companyId: 2,
    hiddenCostFields: ["hide_tab_parties_suppliers"],
  });
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByRole("tab", { name: "Customers", selected: true })).toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Suppliers" })).not.toBeInTheDocument();
  expect(currentUrl()).toBe("/factory/parties?section=customers&tab=child");
  expect(loadAccess.mock.calls).toEqual([[1], [2], [2]]);
});

it("hides tabs when refreshing a previously confirmed access query fails", async () => {
  openUrl("/factory/parties?section=suppliers");
  const loadAccess = vi.fn(async () => factoryFullAccess());
  const { client } = renderPage(FactoryPartiesHub, loadAccess);
  expect(await screen.findByRole("tab", { name: "Suppliers", selected: true })).toBeInTheDocument();

  loadAccess.mockRejectedValueOnce(new Error("Refresh failed"));
  await act(async () => client.invalidateQueries({ queryKey: [ACCESS_URL, 1] }));

  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expectProtectedContentHidden();
  expect(currentUrl()).toBe("/factory/parties?section=suppliers");
});

it("keeps access pending without a selected company and does not change the URL", async () => {
  company.id = undefined;
  openUrl("/factory/parties?section=suppliers");
  const loadAccess = vi.fn(async () => factoryFullAccess());
  renderPage(FactoryPartiesHub, loadAccess);

  expect(screen.getByRole("heading", { name: "Loading Factory access" })).toBeInTheDocument();
  expect(screen.queryByTestId("restricted-tabs-state")).not.toBeInTheDocument();
  expectProtectedContentHidden();
  await waitFor(() => expect(loadAccess).not.toHaveBeenCalled());
  expect(currentUrl()).toBe("/factory/parties?section=suppliers");
});

describe("Accounts access state", () => {
  const accounts = [
    {
      id: "ledger-1",
      accountId: 1,
      type: "ledger",
      code: "1000",
      name: "Cash account",
      balance: 50,
      balanceSide: "Dr",
      active: true,
    },
  ];

  function expectAccountsHidden() {
    expect(screen.queryByRole("tab", { name: "View Accounts" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("accounts-summary")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-create-account")).not.toBeInTheDocument();
  }

  beforeEach(() => {
    stubFetchRoutes({
      "/api/factory/accounts/list": { accounts },
      "/api/accounts/all": { accounts },
      "/api/factory/fx-agent-wallets": { wallets: [] },
    });
    openUrl("/factory/accounts");
  });

  it("waits for scoped access, offers retry, then opens the granted account views", async () => {
    const pending = deferredAccess();
    const loadAccess = vi
      .fn<(companyId: number) => Promise<FactoryMyAccess>>()
      .mockReturnValueOnce(pending.response)
      .mockResolvedValueOnce(factoryFullAccess());
    renderPage(AccountsLegacy, loadAccess);

    expect(screen.getByRole("heading", { name: "Loading Factory access" })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expectAccountsHidden();

    await act(async () => pending.reject(new Error("Access request failed")));
    expect(await screen.findByRole("alert")).toHaveTextContent("Factory access could not be loaded");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expectAccountsHidden();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("tab", { name: "View Accounts", selected: true })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Find Voucher" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("accounts-with-balance-count")).toHaveTextContent("1"));
    expect(screen.getByTestId("button-create-account")).toBeEnabled();
    expect(loadAccess.mock.calls).toEqual([[1], [1]]);
  });

  it("waits for the new company, applies partial grants, then shows confirmed restriction", async () => {
    const secondCompany = deferredAccess();
    const loadAccess = vi
      .fn<(companyId: number) => Promise<FactoryMyAccess>>()
      .mockResolvedValueOnce(factoryFullAccess())
      .mockReturnValueOnce(secondCompany.response);
    const view = renderPage(AccountsLegacy, loadAccess);
    expect(await screen.findByRole("tab", { name: "View Accounts" })).toBeInTheDocument();

    company.id = 2;
    view.rerender();
    expect(screen.getByRole("heading", { name: "Loading Factory access" })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expectAccountsHidden();

    const restrictedCompany = {
      ...factoryFullAccess(),
      companyId: 2,
      hiddenCostFields: ["hide_tab_accounts_view"],
    };
    await act(async () => secondCompany.resolve(restrictedCompany));
    expect(await screen.findByRole("tab", { name: "Find Voucher", selected: true })).toBeInTheDocument();
    expectAccountsHidden();

    loadAccess.mockResolvedValueOnce({
      ...restrictedCompany,
      hiddenCostFields: [...restrictedCompany.hiddenCostFields, "hide_tab_accounts_find_voucher"],
    });
    await act(async () => view.client.invalidateQueries({ queryKey: [ACCESS_URL, 2] }));
    expect(await screen.findByTestId("restricted-tabs-state")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expectAccountsHidden();
    expect(loadAccess.mock.calls).toEqual([[1], [2], [2]]);
  });

  it("opens ERP Accounts and its figures independently of Factory permissions", async () => {
    pageState.companyType = "erp";
    pageState.appMode = "erp";
    openUrl("/accounts");
    const loadAccess = vi.fn(async () => factoryFullAccess());
    renderPage(AccountsLegacy, loadAccess);

    expect(screen.getByRole("tab", { name: "View Accounts", selected: true })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Find Voucher" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("accounts-with-balance-count")).toHaveTextContent("1"));
    expect(loadAccess).not.toHaveBeenCalled();
  });
});
