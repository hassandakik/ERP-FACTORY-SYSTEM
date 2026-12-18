/**
 * Wave H coverage for large production surfaces that were still at 0% lines.
 *
 * These are executable mount contracts, not source-text assertions. Each test
 * renders the real component tree with the same deterministic providers used by
 * the rest of the UI suite and asserts a control or empty-state unique to that
 * production surface.
 */
import React, { type ComponentType, type ReactNode } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { renderWithProviders, stubFetch } from "./helpers";

beforeAll(() => stubFetch());

vi.mock("wouter", () => ({
  useLocation: () => ["/", vi.fn()],
  useRoute: () => [false, {}],
  useSearch: () => "",
  useParams: () => ({}),
  Link: ({ children, ...p }: { children?: ReactNode } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...p}>{children}</a>
  ),
  Route: ({ component: C }: { component?: ComponentType }) => (C ? <C /> : null),
  Switch: ({ children }: { children?: ReactNode }) => <>{children}</>,
  Redirect: () => null,
}));

vi.mock("@/contexts/AppModeContext", () => ({
  useAppMode: () => "erp",
  useModePrefix: () => "",
  AppModeProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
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
  CompanyProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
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
  LocationProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/CursorNavContext", () => ({
  useCursorNav: () => ({ register: vi.fn(), unregister: vi.fn(), config: {} }),
  CursorNavProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

describe("Wave H zero-coverage production surfaces", () => {
  it("mounts ContainerDetail and reaches its missing-container contract", async () => {
    const { default: ContainerDetail } = await import("@/pages/container-detail-page/ContainerDetail");
    renderWithProviders(<ContainerDetail />);
    expect(await screen.findByText("Container not found")).toBeInTheDocument();
  });

  it("mounts FactoryInvoiceDetail and reaches its missing-invoice contract", async () => {
    const { default: FactoryInvoiceDetail } =
      await import("@/pages/factory/invoice-detail-bilingual/FactoryInvoiceDetail");
    renderWithProviders(<FactoryInvoiceDetail />);
    expect(await screen.findByTestId("text-not-found")).toHaveTextContent("Invoice not found");
  });

  it("mounts FactoryOtwTrackingTab and renders its empty OTW state", async () => {
    const { default: FactoryOtwTrackingTab } =
      await import("@/pages/factory/dailyproductionreport/FactoryOtwTrackingTab");
    renderWithProviders(<FactoryOtwTrackingTab />);
    expect(await screen.findByText("No containers currently on the way.")).toBeInTheDocument();
  });

  it("mounts FactoryStockAllocationV5 and exposes the create-proforma action", async () => {
    const { default: FactoryStockAllocationV5 } =
      await import("@/pages/factory/factorystockallocationv5/FactoryStockAllocationV5");
    renderWithProviders(
      <TooltipProvider>
        <FactoryStockAllocationV5 />
      </TooltipProvider>
    );
    expect(await screen.findByTestId("button-v5-open-create-proforma")).toBeInTheDocument();
  });

  it("hides zero-stock V5 create-proforma products by default and reveals them on demand", async () => {
    const { default: CreateProformaV5Drawer } =
      await import("@/pages/factory/stock-allocation-v5-proforma/CreateProformaV5Drawer");
    const articleRows = [
      {
        articleCode: "BAL-101",
        productName: "Test Bale",
        stockAvailable: 12,
        currentStock: 9,
        expectedToLoad: 2,
        totalLoaded: 3,
        freeToPromise: 7,
      },
      {
        articleCode: "BAL-102",
        productName: "Expected Only",
        stockAvailable: 0,
        currentStock: 0,
        expectedToLoad: 5,
        totalLoaded: 0,
        freeToPromise: -5,
      },
      {
        articleCode: "BAL-103",
        productName: "Loading Only",
        stockAvailable: 3,
        currentStock: 0,
        expectedToLoad: 0,
        totalLoaded: 3,
        freeToPromise: 0,
      },
      {
        articleCode: "BAL-105",
        productName: "Pending Verification Only",
        stockAvailable: 21,
        currentStock: 0,
        expectedToLoad: 0,
        totalLoaded: 0,
        freeToPromise: 21,
      },
      {
        articleCode: "BAL-104",
        productName: "In Stock With Shortage",
        stockAvailable: 2,
        currentStock: 2,
        expectedToLoad: 5,
        totalLoaded: 0,
        freeToPromise: -3,
      },
    ];

    const view = renderWithProviders(
      <CreateProformaV5Drawer open onClose={vi.fn()} onSuccess={vi.fn()} articleRows={articleRows} />
    );

    // Creation is a full page since 0d18717 (no longer a dialog).
    expect(await screen.findByTestId("page-create-proforma-v5")).toBeInTheDocument();
    expect(screen.getByTestId("select-v5-proforma-customer")).toBeInTheDocument();
    // The drawer renders mobile cards and the desktop table together; CSS shows one.
    expect(screen.getAllByText("BAL-101").length).toBeGreaterThan(0);
    expect(screen.getAllByText("BAL-104").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("BAL-102")).toHaveLength(0);
    expect(screen.queryAllByText("BAL-103")).toHaveLength(0);
    expect(screen.queryAllByText("BAL-105")).toHaveLength(0);
    const toggleZero = screen.getByTestId("button-v5-toggle-zero");
    expect(toggleZero).toHaveTextContent("Show 0-stock (3)");
    fireEvent.click(toggleZero);
    expect(toggleZero).toHaveTextContent("Hide 0-stock (3)");
    expect(screen.getAllByText("BAL-102").length).toBeGreaterThan(0);
    expect(screen.getAllByText("BAL-103").length).toBeGreaterThan(0);
    expect(screen.getAllByText("BAL-105").length).toBeGreaterThan(0);
    fireEvent.click(toggleZero);
    expect(screen.queryAllByText("BAL-102")).toHaveLength(0);
    expect(screen.queryAllByText("BAL-103")).toHaveLength(0);
    expect(screen.queryAllByText("BAL-105")).toHaveLength(0);

    fireEvent.click(screen.getByTestId("button-v5-show-negative-only"));
    expect(screen.queryAllByText("BAL-101")).toHaveLength(0);
    expect(screen.getAllByText("BAL-104").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("BAL-102")).toHaveLength(0);
    expect(screen.queryAllByText("BAL-103")).toHaveLength(0);
    expect(screen.queryAllByText("BAL-105")).toHaveLength(0);

    fireEvent.click(screen.getByTestId("button-v5-hide-non-positive"));
    expect(screen.getAllByText("BAL-101").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("BAL-104")).toHaveLength(0);
    expect(screen.queryAllByText("BAL-102")).toHaveLength(0);
    expect(screen.queryAllByText("BAL-103")).toHaveLength(0);
    expect(screen.queryAllByText("BAL-105")).toHaveLength(0);

    // Radix FocusScope dispatches its unmount autofocus event from a zero-delay
    // timer. Flush it while this file's jsdom Event realm is still active; if
    // it leaks into the next serialized test file, jsdom correctly rejects the
    // prior realm's CustomEvent and Vitest reports an unhandled exception.
    view.unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});
