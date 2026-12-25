/**
 * Shared deterministic context mocks for page-mount tests.
 *
 * `renders.test.tsx` and `renders-uncovered-pages.test.tsx` each inline the
 * same block. New page suites reuse this module instead:
 *
 *   vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
 *   vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
 *
 * `pageState` is mutable so a suite can switch company type, app mode or
 * location between cases without re-declaring the mocks.
 */
import type { ComponentProps, ComponentType, ReactNode } from "react";

/** Props of the stand-in components below that only render their children. */
type ChildrenProps = { children?: ReactNode };
import React from "react";
import { completeReadAnswer } from "./completeReadStubs";

export const pageState = {
  companyType: "erp" as string,
  appMode: "erp" as string,
  location: "/",
  params: {} as Record<string, string>,
  search: "",
  selectedLocation: null as null | { id: number; name: string; [key: string]: unknown },
  navigate: vi.fn(),
};

export function resetPageState() {
  pageState.companyType = "erp";
  pageState.appMode = "erp";
  pageState.location = "/";
  pageState.params = {};
  pageState.search = "";
  pageState.selectedLocation = null;
  pageState.navigate = vi.fn();
}

export const wouterMock = {
  useLocation: () => [pageState.location, (to: string) => pageState.navigate(to)],
  useRoute: () => [Object.keys(pageState.params).length > 0, pageState.params],
  useSearch: () => pageState.search,
  useParams: () => pageState.params,
  useSearchParams: () => [new URLSearchParams(pageState.search), vi.fn()],
  Link: ({ children, href, ...p }: ComponentProps<"a"> & { href?: string }) => (
    <a href={href} {...p}>
      {children}
    </a>
  ),
  Route: ({
    component: C,
    children,
  }: {
    component?: ComponentType;
    children?: ReactNode | ((params: Record<string, string>) => ReactNode);
  }) => (C ? <C /> : typeof children === "function" ? children({}) : children),
  Switch: ({ children }: ChildrenProps) => <>{children}</>,
  Redirect: () => null,
  Router: ({ children }: ChildrenProps) => <>{children}</>,
};

export const appModeMock = {
  useAppMode: () => pageState.appMode,
  useModePrefix: () => (pageState.appMode === "factory" ? "/factory" : ""),
  AppModeProvider: ({ children }: ChildrenProps) => <>{children}</>,
  getModePrefix: (mode?: string) => (mode === "factory" ? "/factory" : ""),
};

export const companyMock = {
  // Inside the provider the optional hook answers the same company as useCompany.
  useOptionalCompany: () => companyMock.useCompany(),
  useCompany: () => ({
    selectedCompany: {
      id: 1,
      name: "Test Co",
      code: "TC",
      active: true,
      companyType: pageState.companyType,
      baseCurrency: "USD",
    },
    companies: [],
    isLoading: false,
    selectCompany: vi.fn(),
  }),
  CompanyProvider: ({ children }: ChildrenProps) => <>{children}</>,
};

const money = (v: unknown) => `$${Number(v ?? 0).toFixed(2)}`;

export const currencyMock = {
  useCurrencyContext: () => ({
    selectedCurrency: "USD",
    exchangeRate: 1,
    isLoadingRate: false,
    isLoadingCompany: false,
    baseCurrency: "USD",
    displayCurrency: "USD",
    isMultiCurrency: false,
    formatAmount: money,
    formatAmountRaw: money,
    formatCashAmount: money,
    formatHistoricalBaseAmount: money,
    convertToDisplay: (v: number) => v,
    convertToUSD: (v: number) => v,
    setCurrency: vi.fn(),
    toggleCurrency: vi.fn(),
  }),
  CurrencyProvider: ({ children }: ChildrenProps) => <>{children}</>,
};

export const dateFormatMock = {
  useOptionalDateFormat: () => ({ dateFormat: "MM/DD/YYYY" }),
  useDateFormat: () => ({
    dateFormat: "MM/DD/YYYY",
    setDateFormat: vi.fn(),
    formatDisplayDate: (d: unknown) => String(d ?? ""),
    formatShortDate: (d: unknown) => String(d ?? ""),
    formatDisplayTime: (d: unknown) => String(d ?? ""),
    formatDisplayDateTime: (d: unknown) => String(d ?? ""),
    isLoading: false,
    isPending: false,
  }),
  DateFormatProvider: ({ children }: ChildrenProps) => <>{children}</>,
};

export const connectivityMock = {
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
  ConnectivityProvider: ({ children }: ChildrenProps) => <>{children}</>,
};

export const locationContextMock = {
  useLocation: () => ({ selectedLocation: pageState.selectedLocation, setSelectedLocation: vi.fn() }),
  LocationProvider: ({ children }: ChildrenProps) => <>{children}</>,
};

export const cursorNavMock = {
  useCursorNav: () => ({ register: vi.fn(), unregister: vi.fn(), config: {} }),
  CursorNavProvider: ({ children }: ChildrenProps) => <>{children}</>,
};

/**
 * GET /api/factory/my-access for the mocked company (id 1). Factory pages fail
 * closed: they render nothing permission-gated unless the response names the
 * selected company and grants Factory access, so a generic `[]` or seeded row
 * is correctly treated as "no access". Mount suites therefore answer this
 * endpoint with a real full-access payload unless a case overrides it.
 */
export const FACTORY_MY_ACCESS_URL = "/api/factory/my-access";
export function factoryFullAccess() {
  return {
    fullAccess: true,
    pageKeys: [],
    hasErpAccess: true,
    hasFactoryAccess: true,
    hiddenCostFields: [],
    hideAllCosts: false,
    companyId: 1,
    companyName: "Test Co",
  };
}

/**
 * Route-aware fetch stub. `routes` maps a URL prefix to the JSON body returned
 * for it; the longest matching prefix wins and anything else gets `[]`. This
 * lets a page render populated rows (the positive path) instead of only its
 * empty state.
 */
export function stubFetchRoutes(overrides: Record<string, unknown> = {}) {
  const routes: Record<string, unknown> = { [FACTORY_MY_ACCESS_URL]: factoryFullAccess(), ...overrides };
  const prefixes = Object.keys(routes).sort((a, b) => b.length - a.length);
  const fetchMock = vi.fn(async (input: unknown) => {
    const url = String(typeof input === "string" ? input : ((input as { url?: unknown } | null)?.url ?? input));
    const match = prefixes.find((p) => url.startsWith(p));
    const body = match ? routes[match] : (completeReadAnswer(url, []) ?? []);
    return {
      ok: true,
      status: 200,
      json: async () => body,
      text: async () => JSON.stringify(body),
      blob: async () => new Blob([JSON.stringify(body)]),
      headers: new Headers({ "content-type": "application/json" }),
      clone() {
        return this;
      },
    };
  });
  Object.assign(globalThis, { fetch: fetchMock });
  return fetchMock;
}

/**
 * Generic seeded rows for "positive path" page mounts: every GET answers three
 * records carrying the field names list pages commonly read. The array also
 * carries the paginated envelope fields, so pages that read `data.items`
 * and pages that read the array directly both get rows.
 */
export function seededRecord(i: number) {
  return {
    id: i,
    name: `Name ${i}`,
    legalName: `Cust ${i}`,
    code: `C${i}`,
    companyId: 1,
    locationId: 1,
    stockItemId: i,
    customerId: i,
    supplierId: i,
    workerId: i,
    containerId: i,
    accountId: i,
    voucherId: i,
    quantity: 10 * i,
    qty: 10 * i,
    amount: 100 * i,
    total: 100 * i,
    balance: 50 * i,
    rate: 5,
    price: 5,
    status: "active",
    date: "2026-09-01",
    createdAt: "2026-09-01T10:00:00Z",
    voucherDate: "2026-09-01",
    description: `Desc ${i}`,
    notes: "",
    active: true,
    type: "Sales",
    voucherType: "Sales",
    accountType: "Asset",
    locationName: "Main",
    itemName: `Item ${i}`,
    stockItemName: `Item ${i}`,
    customerName: `Cust ${i}`,
    supplierName: `Supp ${i}`,
    containerNumber: `CONT${i}`,
    username: `user${i}`,
    role: "Admin",
    weight: 100,
    kg: 100,
  };
}

/** Three records as an array that also answers the paginated envelope fields. */
export function seededPayload() {
  const records = [seededRecord(1), seededRecord(2), seededRecord(3)];
  return Object.assign(records, {
    items: records,
    rows: records,
    data: records,
    results: records,
    total: 3,
    totalCount: 3,
    page: 1,
    pageSize: 50,
    totalPages: 1,
    hasMore: false,
  });
}

/**
 * Answers every request with seeded rows. `overrides` maps a URL fragment to a
 * payload for endpoints whose rows have a nested shape the generic record
 * cannot satisfy.
 */
export function stubSeededFetch(routeOverrides: Record<string, () => unknown> = {}) {
  const overrides: Record<string, () => unknown> = {
    [FACTORY_MY_ACCESS_URL]: factoryFullAccess,
    "/api/settings/role-permissions?view=customTypes": () => ({ companyId: 1, revision: 0, types: [], people: [] }),
    ...routeOverrides,
  };
  Object.assign(globalThis, {
    fetch: vi.fn(async (input: unknown) => ({
      ok: true,
      status: 200,
      json: async () => {
        const url = String(input);
        const match = Object.keys(overrides).find((fragment) => url.includes(fragment));
        if (match) return overrides[match]();
        return completeReadAnswer(url, [seededRecord(1), seededRecord(2), seededRecord(3)]) ?? seededPayload();
      },
      text: async () => "",
      blob: async () => new Blob([]),
      arrayBuffer: async () => new ArrayBuffer(0),
      headers: new Headers({ "content-type": "application/json" }),
      clone() {
        return this;
      },
    })),
  });
}
