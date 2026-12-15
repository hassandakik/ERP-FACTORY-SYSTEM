import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { Route } from "wouter";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import GITMockup from "@/pages/git-mockup/GITMockup";
import ImportStockItems from "@/pages/ImportStockItems";
import TrackingHub from "@/pages/hub/TrackingHub";
import DailyProductionReport from "@/pages/factory/dailyproductionreport/DailyProductionReport";
import FactoryCustomerStatement from "@/pages/factory/factorycustomerstatement/FactoryCustomerStatement";
import FactoryImport from "@/pages/factory/factoryimport/FactoryImport";
import FactoryKpis from "@/pages/factory/kpis/FactoryKpis";
import FactoryLoadingDispatch from "@/pages/factory/loading-dispatch/FactoryLoadingDispatch";
import FactorySheetsAndSacks from "@/pages/factory/factorysheetsandsacks/FactorySheetsAndSacks";
import { installFakeApi, respond } from "./fakeApi";

import { factoryFullAccess } from "./pageMocks";

vi.mock("@/contexts/CompanyContext", () => {
  const company = { selectedCompany: { id: 1, name: "Test Co", role: "Developer", companyType: "factory" } };
  return { useCompany: () => company, useOptionalCompany: () => company };
});

// Exercise the actual tab owners, without loading unrelated tab panel workflows.
vi.mock("@/pages/tracking/TrackingContainersTab", () => ({ default: () => "Tracking containers panel" }));
vi.mock("@/pages/transporterstatement/TransporterStatement", () => ({ default: () => "Transporter panel" }));
vi.mock("@/pages/git-mockup/TabDetail", () => ({ TabDetail: () => "GIT detail panel" }));
vi.mock("@/pages/git-mockup/TabTruckLocation", () => ({ TabTruckLocation: () => "GIT trucks panel" }));
vi.mock("@/pages/git-mockup/TabAgentDuty", () => ({ TabAgentDuty: () => "GIT agents panel" }));
vi.mock("@/pages/factory/dailyproductionreport/FactoryOtwTrackingTab", () => ({
  default: () => "Overview tracking panel",
}));
vi.mock("@/pages/factory/dailyproductionreport/FactoryShippingContainers", () => ({
  default: () => "Overview shipping panel",
}));
vi.mock("@/pages/factory/dailyproductionreport/FactoryStatusBuilder", () => ({
  default: () => "Overview sheets panel",
}));
vi.mock("@/pages/factory/dailyproductionreport/components/ProductionTabPanel", () => ({
  ProductionTabPanel: () => "Overview production panel",
}));
vi.mock("@/pages/factory/factorysheetsandsacks/components/MovementLog", () => ({
  MovementLog: () => "Sheets and sacks movement panel",
}));

const accessUrl = "/api/factory/my-access";
const access = factoryFullAccess();
const authUrl = "/api/auth/me";
let api: ReturnType<typeof installFakeApi>;
const admin = { id: "test-user", username: "test-user", currentCompanyId: 1, currentRole: "Admin", role: "Admin" };
const operator = { ...admin, currentRole: "Staff", role: "Staff" };
const dispatchPath = "/factory/sales/loading/dispatch/42";
const statementPage = <Route path="/factory/customers/:id" component={FactoryCustomerStatement} />;
const dispatchPage = <Route path="/factory/sales/loading/dispatch/:orderId" component={FactoryLoadingDispatch} />;

function mount(page: ReactElement, user: typeof admin | null = admin, seed?: (client: QueryClient) => void) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
        queryFn: async ({ queryKey }) => {
          const url = String(queryKey[0]);
          const response = await fetch(url);
          if (!response.ok) throw new Error("Request failed for " + url);
          return response.json();
        },
      },
    },
  });
  if (user) client.setQueryData([authUrl], user);
  seed?.(client);
  const view = render(
    <QueryClientProvider client={client}>
      <ApplicationLanguageProvider>
        <AppModeProvider mode="factory">
          <CurrencyProvider>
            <DateFormatProvider>{page}</DateFormatProvider>
          </CurrencyProvider>
        </AppModeProvider>
      </ApplicationLanguageProvider>
    </QueryClientProvider>
  );
  return { ...view, client };
}

function currentUrl() {
  return window.location.pathname + window.location.search + window.location.hash;
}

function navigate(url: string, event = "popstate") {
  act(() => {
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(event));
  });
}

async function selectedTab(name: string | RegExp) {
  return screen.findByRole("tab", { name, selected: true });
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  localStorage.clear();
  api = installFakeApi()
    .get(accessUrl, access)
    .get("/api/factory/settings", { companyId: access.companyId })
    .get("/api/factory/production-value-report", respond(503))
    .get("/api/factory/workers/attendance-report", { dates: [], workers: [] })
    .get("/api/factory/monthly-salary-summary", respond(503))
    .get("/api/factory/customers/42/statement", {
      customer: { id: 42, legalName: "Example Customer", active: true },
      invoices: [],
      balanceHistory: [],
      currentBalance: 0,
      currentBalanceSide: "Dr",
      openingBalance: 0,
      openingBalanceSide: "Dr",
    })
    .get("/api/factory/customer-orders/42", { bales: [] })
    .get("/api/factory/customer-orders/42/loading-dispatches", { dispatches: [] })
    .get("/api/factory/customer-orders/42/loading-dispatches/order-overview", respond(503))
    .get("/api/factory/customer-orders/42/loading-dispatches/release-readiness", respond(503));
});

const pageCases = [
  {
    page: <GITMockup />,
    path: "/git",
    linked: "trucks",
    linkedLabel: "Truck / Location",
    other: "agents",
    otherLabel: "Agent / Duty",
  },
  {
    page: <GITMockup />,
    path: "/mock-git",
    linked: "agents",
    linkedLabel: "Agent / Duty",
    other: "detail",
    otherLabel: "Detail",
  },
  {
    page: <ImportStockItems />,
    path: "/import-stock-items",
    linked: "barcodes",
    linkedLabel: "Barcodes",
    other: "categories",
    otherLabel: "Update Categories",
  },
  {
    page: <FactoryImport />,
    path: "/factory/import",
    linked: "raw-stock",
    linkedLabel: "Raw Stock",
    other: "ob-edit",
    otherLabel: "Edit Opening Balance",
  },
  {
    page: <FactoryKpis />,
    path: "/factory/intelligence/kpis",
    linked: "workers",
    linkedLabel: "Worker Performance",
    other: "mixes",
    otherLabel: "Mix Efficiency",
  },
  {
    page: statementPage,
    path: "/factory/customers/42",
    linked: "pricelist",
    linkedLabel: "Price List",
    other: "statement",
    otherLabel: "Statement",
  },
  {
    page: <FactorySheetsAndSacks />,
    path: "/factory/sheets-sacks",
    linked: "movements",
    linkedLabel: "Movement Log",
    other: "stock",
    otherLabel: "Current Stock",
  },
  {
    page: dispatchPage,
    path: dispatchPath,
    linked: "invoice",
    linkedLabel: "Final Invoice",
    other: "charges",
    otherLabel: "Charges",
  },
];

it.each(pageCases)(
  "restores and updates standalone tab state on $path",
  async ({ page, path, linked, linkedLabel, other, otherLabel }) => {
    const directUrl = path + "?tab=" + linked + "&keep=1#main-content";
    const otherUrl = path + "?tab=" + other + "&keep=1#main-content";
    window.history.replaceState({}, "", directUrl);
    const view = mount(page);
    expect(await selectedTab(linkedLabel)).toBeInTheDocument();
    expect(currentUrl()).toBe(directUrl);

    const historyLength = window.history.length;
    fireEvent.click(screen.getByRole("tab", { name: otherLabel }));
    expect(await selectedTab(otherLabel)).toBeInTheDocument();
    expect(currentUrl()).toBe(otherUrl);
    expect(window.history.length).toBe(historyLength);

    view.unmount();
    mount(page);
    expect(await selectedTab(otherLabel)).toBeInTheDocument();

    navigate(directUrl);
    expect(await selectedTab(linkedLabel)).toBeInTheDocument();
    navigate(otherUrl, "pushState");
    expect(await selectedTab(otherLabel)).toBeInTheDocument();
  }
);

it("preserves an unrelated percent fragment while restoring and changing a standalone tab", async () => {
  const url = "/git?tab=trucks&keep=1#50%";
  window.history.replaceState({ source: "bookmark" }, "", url);
  mount(<GITMockup />);

  expect(await selectedTab("Truck / Location")).toBeInTheDocument();
  expect(currentUrl()).toBe(url);
  fireEvent.click(screen.getByRole("tab", { name: "Agent / Duty" }));
  expect(await selectedTab("Agent / Duty")).toBeInTheDocument();
  expect(currentUrl()).toBe("/git?tab=agents&keep=1#50%");
  expect(window.history.state).toEqual({ source: "bookmark" });
});

it.each([
  {
    page: <TrackingHub />,
    path: "/tracking",
    section: "git-tracking",
    initialTab: "trucks",
    initialLabel: "Truck / Location",
    legacyTab: "agents",
    legacyLabel: "Agent / Duty",
  },
  {
    page: <DailyProductionReport />,
    path: "/factory/production-report",
    section: "sheets-sacks",
    initialTab: "stock",
    initialLabel: "Current Stock",
    legacyTab: "movements",
    legacyLabel: "Movement Log",
  },
])(
  "updates a mounted $section child on a same-section legacy popstate",
  async ({ page, path, section, initialTab, initialLabel, legacyTab, legacyLabel }) => {
    const url = `${path}?section=${section}&tab=${initialTab}`;
    window.history.replaceState({}, "", url);
    const warmView = mount(page);
    expect(await selectedTab(initialLabel)).toBeInTheDocument();
    warmView.unmount();

    // A cached child chunk can mount in the same commit as its parent section.
    mount(page);
    expect(await selectedTab(initialLabel)).toBeInTheDocument();
    navigate(`${path}?tab=${legacyTab}&keep=1#tab=${section}`);

    await waitFor(() => expect(currentUrl()).toBe(`${path}?tab=${legacyTab}&keep=1&section=${section}`));
    expect(await selectedTab(legacyLabel)).toBeInTheDocument();
  }
);

it("restores both Tracking tab levels, clears the child on section switches, and uses legacy Tracking links", async () => {
  window.history.replaceState({}, "", "/tracking?tab=git-tracking&keep=1");
  const view = mount(<TrackingHub />);
  expect(await selectedTab("GIT Tracking")).toBeInTheDocument();
  expect(await selectedTab("Detail")).toBeInTheDocument();
  expect(new URLSearchParams(window.location.search).get("section")).toBe("git-tracking");

  fireEvent.click(screen.getByRole("tab", { name: "Truck / Location" }));
  expect(currentUrl()).toBe("/tracking?keep=1&section=git-tracking&tab=trucks");
  expect(await screen.findByText("GIT trucks panel")).toBeInTheDocument();

  view.unmount();
  mount(<TrackingHub />);
  expect(await selectedTab("GIT Tracking")).toBeInTheDocument();
  expect(await selectedTab("Truck / Location")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("tab", { name: "Transporter Statement" }));
  expect(await selectedTab("Transporter Statement")).toBeInTheDocument();
  expect(currentUrl()).toBe("/tracking?keep=1&section=transporter-statement");
  navigate("/tracking?section=git-tracking&tab=agents");
  expect(await selectedTab("Agent / Duty")).toBeInTheDocument();
  navigate("/tracking?section=containers-otw");
  expect(await selectedTab("Containers OTW")).toBeInTheDocument();
  expect(currentUrl()).toBe("/tracking?section=containers-otw");
});

it("restores both Overview tab levels and retains existing links", async () => {
  window.history.replaceState({}, "", "/factory/production-report?tab=sheets-sacks");
  const view = mount(<DailyProductionReport />);
  expect(await selectedTab("Sheets & Sacks")).toBeInTheDocument();
  expect(await selectedTab("Current Stock")).toBeInTheDocument();
  expect(currentUrl()).toBe("/factory/production-report?section=sheets-sacks&tab=stock");

  fireEvent.click(screen.getByRole("tab", { name: "Movement Log" }));
  expect(await screen.findByText("Sheets and sacks movement panel")).toBeInTheDocument();
  expect(currentUrl()).toBe("/factory/production-report?section=sheets-sacks&tab=movements");

  view.unmount();
  mount(<DailyProductionReport />);
  expect(await selectedTab("Sheets & Sacks")).toBeInTheDocument();
  expect(await selectedTab("Movement Log")).toBeInTheDocument();

  navigate("/factory/production-report?tab=shipping");
  expect(await selectedTab("Shipping")).toBeInTheDocument();
  expect(currentUrl()).toBe("/factory/production-report?section=shipping");
  navigate("/factory/production-report?section=sheets-sacks&tab=stock");
  expect(await selectedTab("Current Stock")).toBeInTheDocument();
});

it.each([
  {
    page: <FactoryImport />,
    url: "/factory/import?tab=bales",
    hidden: "hide_tab_import_bales",
    hiddenLabel: "Bales Inventory",
    fallback: "suppliers",
    fallbackLabel: "Supplier Balances",
  },
  {
    page: <FactoryKpis />,
    url: "/factory/intelligence/kpis?tab=mixes",
    hidden: "hide_tab_kpis_mix_efficiency",
    hiddenLabel: "Mix Efficiency",
    fallback: "daily",
    fallbackLabel: "Daily Production",
  },
  {
    page: statementPage,
    url: "/factory/customers/42?tab=pricelist",
    hidden: "hide_tab_customer_pricelist",
    hiddenLabel: "Price List",
    fallback: "statement",
    fallbackLabel: "Statement",
  },
  {
    page: <FactorySheetsAndSacks />,
    url: "/factory/sheets-sacks?tab=movements",
    hidden: "hide_tab_sheets_movements",
    hiddenLabel: "Movement Log",
    fallback: "stock",
    fallbackLabel: "Current Stock",
  },
])(
  "falls back from a restricted request on $url",
  async ({ page, url, hidden, hiddenLabel, fallback, fallbackLabel }) => {
    api.get(accessUrl, { ...access, hiddenCostFields: [hidden] });
    window.history.replaceState({}, "", url);
    mount(page);

    expect(await selectedTab(fallbackLabel)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: hiddenLabel })).toBeNull();
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("tab")).toBe(fallback));
  }
);

it("withholds Dispatch financial tabs and restores Trips for a nonfinancial role", async () => {
  window.history.replaceState({}, "", dispatchPath + "?tab=invoice");
  mount(dispatchPage, operator);

  expect(await selectedTab(/Trips/)).toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Final Invoice" })).toBeNull();
  expect(screen.queryByRole("tab", { name: "Charges" })).toBeNull();
  expect(currentUrl()).toBe(dispatchPath + "?tab=trips");
});

/** A client-rect list of `count` empty rects (jsdom computes no layout; callers read only its length). */
function clientRects(count: number): DOMRectList {
  const rects = Array.from({ length: count }, () => new DOMRect());
  return Object.assign(rects, { item: (index: number) => rects[index] ?? null });
}

it("operates Dispatch management tabs with the shared arrow-key and panel behavior", async () => {
  window.history.replaceState({}, "", dispatchPath);
  mount(dispatchPage);

  const list = screen.getByRole("tablist", { name: "Dispatch management sections" });
  const trips = within(list).getByRole("tab", { name: /Trips/ });
  const charges = within(list).getByRole("tab", { name: "Charges" });
  const invoice = within(list).getByRole("tab", { name: "Final Invoice" });
  // jsdom does not compute layout. The shared controls skip offscreen/hidden tabs.
  for (const tab of [trips, charges, invoice]) {
    vi.spyOn(tab, "getClientRects").mockReturnValue(clientRects(1));
  }

  trips.focus();
  fireEvent.keyDown(trips, { key: "ArrowRight" });
  expect(charges).toHaveFocus();
  expect(charges).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel", { name: "Charges" })).toHaveAttribute(
    "id",
    charges.getAttribute("aria-controls")
  );
  fireEvent.keyDown(charges, { key: "End" });
  expect(invoice).toHaveFocus();
  expect(currentUrl()).toBe(dispatchPath + "?tab=invoice");
});

it("preserves an Overview legacy link while access loads or fails", async () => {
  const url = "/factory/production-report?tab=sheets-sacks&keep=1#main-content";
  let finishAccess!: (value: ReturnType<typeof respond>) => void;
  const pending = new Promise<ReturnType<typeof respond>>((resolve) => {
    finishAccess = resolve;
  });
  api.get(accessUrl, () => pending);
  window.history.replaceState({}, "", url);
  mount(<DailyProductionReport />);

  expect(currentUrl()).toBe(url);
  expect(screen.queryByRole("tab", { name: "Sheets & Sacks" })).toBeNull();
  await act(async () => finishAccess(respond(503, { message: "Unavailable" })));
  expect(await screen.findByRole("alert")).toHaveTextContent("Factory access could not be loaded");
  expect(currentUrl()).toBe(url);
  api.get(accessUrl, access);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await selectedTab("Sheets & Sacks")).toBeInTheDocument();
  expect(new URLSearchParams(window.location.search).get("section")).toBe("sheets-sacks");
});

it("preserves the requested KPI URL while permission data is pending and after a failed request", async () => {
  const url = "/factory/intelligence/kpis?tab=mixes&keep=1#main-content";
  let finishAccess!: (value: ReturnType<typeof respond>) => void;
  const pending = new Promise<ReturnType<typeof respond>>((resolve) => {
    finishAccess = resolve;
  });
  api.get(accessUrl, () => pending);
  window.history.replaceState({}, "", url);
  mount(<FactoryKpis />);

  expect(currentUrl()).toBe(url);
  expect(screen.queryByRole("tab")).toBeNull();
  await act(async () => finishAccess(respond(503, { message: "Unavailable" })));
  expect(await screen.findByRole("alert")).toHaveTextContent("Factory access could not be loaded");
  expect(currentUrl()).toBe(url);
  api.get(accessUrl, access);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await selectedTab("Mix Efficiency")).toBeInTheDocument();
  expect(currentUrl()).toBe(url);
});

it.each([
  {
    tab: "workers",
    label: "Worker Performance",
    settings: {
      companyId: access.companyId,
      kpisTabWorkerPerformanceEnabled: false,
      kpisTabMixEfficiencyEnabled: false,
    },
    allowed: false,
  },
  {
    tab: "mixes",
    label: "Mix Efficiency",
    settings: {
      companyId: access.companyId,
      kpisTabWorkerPerformanceEnabled: false,
      kpisTabMixEfficiencyEnabled: true,
    },
    allowed: true,
  },
])("waits for settings before resolving a KPI link to $tab", async ({ tab, label, settings, allowed }) => {
  const path = "/factory/intelligence/kpis";
  const url = `${path}?tab=${tab}&keep=1#main-content`;
  const workers = "/api/factory/kpis/workers";
  const mixes = "/api/factory/kpis/mixes";
  let finishSettings!: (value: typeof settings) => void;
  api.get(
    "/api/factory/settings",
    () =>
      new Promise<typeof settings>((resolve) => {
        finishSettings = resolve;
      })
  );
  window.history.replaceState({}, "", url);
  mount(<FactoryKpis />, admin, (client) => {
    // Other settings consumers can cache an empty fallback after a failed read.
    if (!allowed) client.setQueryData(["/api/factory/settings", access.companyId], {});
  });

  await waitFor(() => expect(api.callsTo("GET", "/api/factory/kpis/daily")).toHaveLength(1));
  expect(api.callsTo("GET", "/api/factory/settings")).toHaveLength(1);
  expect(currentUrl()).toBe(url);
  expect(screen.queryByRole("tab", { name: label })).not.toBeInTheDocument();
  expect(api.callsTo("GET", workers)).toHaveLength(0);
  expect(api.callsTo("GET", mixes)).toHaveLength(0);

  await act(async () => finishSettings(settings));
  await waitFor(() => expect(currentUrl()).toBe(`${path}?tab=${allowed ? tab : "daily"}&keep=1#main-content`));
  expect(await selectedTab(allowed ? label : "Daily Production")).toBeInTheDocument();
  expect(api.callsTo("GET", workers)).toHaveLength(0);
  expect(api.callsTo("GET", mixes)).toHaveLength(allowed ? 1 : 0);
});

it("preserves the KPI link and withholds conditional reads after a settings failure", async () => {
  const url = "/factory/intelligence/kpis?tab=mixes&keep=1";
  api.get("/api/factory/settings", respond(503));
  window.history.replaceState({}, "", url);
  mount(<FactoryKpis />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Factory settings could not be loaded");
  expect(currentUrl()).toBe(url);
  expect(api.callsTo("GET", "/api/factory/kpis/workers")).toHaveLength(0);
  expect(api.callsTo("GET", "/api/factory/kpis/mixes")).toHaveLength(0);

  api.get("/api/factory/settings", { companyId: access.companyId, kpisTabMixEfficiencyEnabled: true });
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await selectedTab("Mix Efficiency")).toBeInTheDocument();
  expect(currentUrl()).toBe(url);
});

it("migrates a recognized Tracking hash and keeps recognized child query state", async () => {
  window.history.replaceState({}, "", "/tracking?tab=agents&keep=1#tab=git-tracking");
  mount(<TrackingHub />);

  expect(await selectedTab("GIT Tracking")).toBeInTheDocument();
  expect(await selectedTab("Agent / Duty")).toBeInTheDocument();
  expect(currentUrl()).toBe("/tracking?tab=agents&keep=1&section=git-tracking");
  fireEvent.click(screen.getByRole("tab", { name: "GIT Tracking" }));
  expect(currentUrl()).toBe("/tracking?tab=agents&keep=1&section=git-tracking");
});

it("leaves an unrelated tab key and hash on a Tracking section without children", async () => {
  const url = "/tracking?section=containers-otw&tab=unrelated#main-content";
  window.history.replaceState({}, "", url);
  mount(<TrackingHub />);

  expect(await selectedTab("Containers OTW")).toBeInTheDocument();
  expect(currentUrl()).toBe(url);
});

it("synchronizes both existing Tracking history entries on browser Back and Forward", async () => {
  const trucks = "/tracking?section=git-tracking&tab=trucks";
  const containers = "/tracking?section=containers-otw";
  window.history.replaceState({}, "", trucks);
  window.history.pushState({}, "", containers);
  mount(<TrackingHub />);

  expect(await selectedTab("Containers OTW")).toBeInTheDocument();
  window.history.back();
  expect(await selectedTab("Truck / Location")).toBeInTheDocument();
  expect(currentUrl()).toBe(trucks);
  window.history.forward();
  expect(await selectedTab("Containers OTW")).toBeInTheDocument();
  expect(currentUrl()).toBe(containers);
});

it("waits for Dispatch authentication before canonicalizing a requested financial tab", async () => {
  const url = dispatchPath + "?tab=invoice";
  let finishAuth!: (value: ReturnType<typeof respond>) => void;
  const pending = new Promise<ReturnType<typeof respond>>((resolve) => {
    finishAuth = resolve;
  });
  api.get(authUrl, () => pending);
  window.history.replaceState({}, "", url);
  const { client } = mount(dispatchPage, null);

  expect(currentUrl()).toBe(url);
  expect(screen.queryByRole("tab", { name: "Final Invoice" })).toBeNull();
  await act(async () => finishAuth(respond(503)));
  await waitFor(() => expect(client.getQueryState([authUrl])?.status).toBe("error"));
  expect(currentUrl()).toBe(url);
  api.get(authUrl, admin);
  await act(async () => {
    await client.refetchQueries({ queryKey: [authUrl] });
  });
  expect(client.getQueryData([authUrl])).toEqual(admin);
  expect(await selectedTab("Final Invoice")).toBeInTheDocument();
  expect(currentUrl()).toBe(url);
});

it("leaves the Overview URL untouched until the first access result without an explicit selection", async () => {
  const url = "/factory/production-report?keep=1";
  let finishAccess!: (value: typeof access) => void;
  const pending = new Promise<typeof access>((resolve) => {
    finishAccess = resolve;
  });
  api.get(accessUrl, () => pending);
  window.history.replaceState({}, "", url);
  mount(<DailyProductionReport />);

  expect(currentUrl()).toBe(url);
  await act(async () => finishAccess(access));
  expect(await selectedTab("Production")).toBeInTheDocument();
  expect(currentUrl()).toBe(url + "&section=production");
});

it("pauses shared tab state mutations until enabled and then reads the latest URL", () => {
  window.history.replaceState({}, "", "/hub?tab=second");
  const { result, rerender } = renderHook(
    ({ enabled }) =>
      useHubQueryState<"first" | "second">({
        key: "tab",
        allowedValues: ["first", "second"],
        defaultValue: "first",
        enabled,
      }),
    { initialProps: { enabled: false } }
  );

  expect(result.current[0]).toBe("first");
  expect(currentUrl()).toBe("/hub?tab=second");
  navigate("/hub#tab=second");
  act(() => result.current[1]("first"));
  expect(currentUrl()).toBe("/hub#tab=second");
  rerender({ enabled: true });
  expect(result.current[0]).toBe("second");
  expect(currentUrl()).toBe("/hub?tab=second");
});
