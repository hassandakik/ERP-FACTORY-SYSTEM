/**
 * The Sales Report's Cost Profit KPI is the booked profit the server reports
 * (recorded sales minus recorded COGS), shown as-is even when the inventory
 * based COGS reconciliation diagnostic disagrees. (The server computing it from
 * sales minus COGS, never cached line profit, is exercised over HTTP in
 * tests/sales-report-booked-profit-http.test.ts.)
 */
import React from "react";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installFakeApi } from "./fakeApi";
import { renderWithProviders } from "./helpers";

vi.mock("wouter", () => ({
  useLocation: () => ["/sales-report", vi.fn()],
  useRoute: () => [false, {}],
  useSearch: () => "",
  useParams: () => ({}),
  Link: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a>,
  Route: () => null,
  Switch: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Redirect: () => null,
}));
vi.mock("@/contexts/AppModeContext", () => ({
  useAppMode: () => "erp",
  useModePrefix: () => "",
  AppModeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  getModePrefix: () => "",
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useOptionalCompany: () => null,
  useCompany: () => ({
    selectedCompany: { id: 1, name: "Test Co", code: "TC", active: true, companyType: "erp" },
    companies: [],
    isLoading: false,
    selectCompany: vi.fn(),
  }),
  CompanyProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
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
    formatAmount: (value: number) => `$${Number(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
    formatAmountRaw: (value: number) => `$${Number(value ?? 0).toFixed(2)}`,
    formatCashAmount: (value: number) => `$${Number(value ?? 0).toFixed(2)}`,
    convertToDisplay: (value: number) => value,
    convertToUSD: (value: number) => value,
    setCurrency: vi.fn(),
    toggleCurrency: vi.fn(),
  }),
}));
vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({
    dateFormat: "MM/DD/YYYY",
    setDateFormat: vi.fn(),
    formatDisplayDate: (date: unknown) => String(date),
    formatShortDate: (date: unknown) => String(date),
    formatDisplayTime: (date: unknown) => String(date),
    formatDisplayDateTime: (date: unknown) => String(date),
    isLoading: false,
    isPending: false,
  }),
}));
vi.mock("@/contexts/ConnectivityContext", () => ({
  useConnectivity: () => ({ status: "online", isOnline: true, isSyncing: false, pendingCount: 0, failedCount: 0 }),
}));
vi.mock("@/contexts/LocationContext", () => ({
  useLocation: () => ({ selectedLocation: null, setSelectedLocation: vi.fn() }),
  LocationProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/contexts/CursorNavContext", () => ({
  useCursorNav: () => ({ register: vi.fn(), unregister: vi.fn() }),
  CursorNavProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

afterEach(() => cleanup());

describe("Sales Report Cost Profit", () => {
  it("shows the server's booked profit, not the inventory reconciliation figure", async () => {
    const api = installFakeApi();
    const summary = {
      groups: [],
      totals: {
        itemCount: 1,
        totalQty: 1,
        totalSales: 339200.81,
        totalCost: 303022.84,
        totalConfiguredCost: 0,
        costProfit: 36177.97,
        configuredProfit: 0,
      },
      companies: [],
    };
    api.get("/api/sales-report/summary", summary);
    api.get("/api/sales-report/cogs-reconciliation", {
      formula: "receipts - closing stock",
      inventoryCogs: 302943.95,
      inventoryProfit: 36256.86,
    });

    // The all-time view (empty dates) is the one that loads the reconciliation diagnostic.
    window.history.replaceState(null, "", "/sales-report?startDate=&endDate=");
    const { default: SalesReport } = await import("@/pages/sales-report/SalesReport");
    renderWithProviders(<SalesReport />);

    await waitFor(() => expect(api.callsTo("GET", "/api/sales-report/cogs-reconciliation")).not.toHaveLength(0));
    await waitFor(() => expect(screen.getByTestId("text-cost-profit").textContent).toMatch(/36,177\.97/));
    expect(screen.getByTestId("text-cost-profit").textContent).not.toMatch(/36,256\.86/);
  });
});

describe("Sales Report period column filters", () => {
  const group = (dateKey: string, totalSales: number, isCreditSale = false) => ({
    date: isCreditSale ? `${dateKey}-credit` : dateKey,
    dateKey,
    totalSales,
    totalCost: totalSales / 2,
    totalConfiguredCost: 0,
    costProfit: totalSales / 2,
    configuredProfit: 0,
    itemCount: 1,
    totalQty: 2,
    isCreditSale,
    hasMixedSales: false,
    items: [],
  });

  it("hides period rows while the Total row keeps the report totals", async () => {
    const api = installFakeApi();
    api.get("/api/sales-report/summary", {
      groups: [group("2026-11-27", 100), group("2026-11-28", 250, true)],
      totals: {
        itemCount: 2,
        totalQty: 4,
        totalSales: 350,
        totalCost: 175,
        totalConfiguredCost: 0,
        costProfit: 175,
        configuredProfit: 0,
      },
      companies: [],
    });
    window.history.replaceState(null, "", "/sales-report?startDate=2026-11-27&endDate=2026-11-28");
    const { default: SalesReport } = await import("@/pages/sales-report/SalesReport");
    renderWithProviders(<SalesReport />);

    await screen.findByTestId("row-sale-2026-11-28-credit");
    await userEvent.keyboard("{ArrowDown}");
    const selected = document.querySelectorAll('tr[data-state="selected"]');
    expect(selected).toHaveLength(1);
    expect(selected[0].getAttribute("data-testid")).toMatch(/^row-sale-/);
    expect(screen.queryByTestId("sales-report-groups-desktop-cost")).toBeNull();
    await userEvent.click(screen.getByTestId("sales-report-groups-desktop-type"));
    const filter = await screen.findByRole("dialog", { name: "Type column filter" });
    await userEvent.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await userEvent.click(within(filter).getByRole("checkbox", { name: "Cash" }));
    await userEvent.click(within(filter).getByRole("button", { name: "Apply" }));

    expect(screen.getByTestId("row-sale-2026-11-27")).toBeInTheDocument();
    expect(screen.queryByTestId("row-sale-2026-11-28-credit")).toBeNull();
    expect(screen.getByText("Total").closest("tr")).toHaveTextContent(/350\.00/);
  });
});
