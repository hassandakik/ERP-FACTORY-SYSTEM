/**
 * ERP Net Position details: the operating reconciliation card is shown only
 * when the effective role is Developer (the session's current role wins over
 * the company and user role), and the Partner Capital / Equity panel only for
 * supplier-partner companies.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Company } from "@/contexts/CompanyContext";

const state = vi.hoisted(() => ({
  company: {} as Partial<Company>,
  reportOptions: vi.fn(),
  stockAdjustmentNet: undefined as number | undefined,
  gcPayable: 0,
  fromDate: undefined as string | undefined,
  toDate: undefined as string | undefined,
}));

vi.mock("@/pages/netprofitdetails/useNetProfitDetailsState", () => ({
  useNetProfitDetailsState: (...options: unknown[]) => {
    state.reportOptions(...options);
    return {
      accountOrder: { canArrange: false, arranging: false, setArranging: () => undefined, isSaving: false },
      clearDates: () => undefined,
      data: {
        income: { total: 0, accounts: [] },
        forUsTotal: 100,
        onUsTotal: 40 + state.gcPayable,
        netPosition: 60 - state.gcPayable,
        stockAdjustmentNet: state.stockAdjustmentNet,
        forUs: { accounts: [{ name: "Customer asset", category: "Customers", value: 100 }] },
        onUs: {
          accounts: [
            { name: "Customer liability", category: "Customers", value: 40 },
            ...(state.gcPayable
              ? [{ name: "GC–LSHI Movement", code: "REPORT_GC_LSHI", category: "Intercompany", value: state.gcPayable }]
              : []),
          ],
        },
        equity: { total: 25, accounts: [] },
      },
      displayLayout: undefined,
      downloadExcel: () => undefined,
      error: null,
      formatAmount: (value: number) => String(value),
      fromDate: state.fromDate,
      fxHistorySide: null,
      isFiltered: false,
      isLoading: false,
      orderActions: undefined,
      parseLocalDate: () => undefined,
      refetch: () => undefined,
      selectFrom: () => undefined,
      selectTo: () => undefined,
      selectedCompany: state.company,
      setFxHistorySide: () => undefined,
      toDate: state.toDate,
    };
  },
}));
vi.mock("@/pages/netprofitdetails/ErpOperatingReconciliation", () => ({
  ErpOperatingReconciliation: () => <div data-testid="operating-reconciliation" />,
}));
vi.mock("@/pages/netprofitdetails/NetProfitDetailsPageHeaderSection", () => ({
  NetProfitDetailsPageHeaderSection: () => null,
  NetProfitDetailsSection: () => null,
}));
vi.mock("@/pages/netprofitdetails/NetProfitFormulaCard", () => ({ NetProfitFormulaCard: () => null }));

import { GcLshiMovementRow, useGcLshiMovement } from "@/pages/netprofitdetails/GcLshiMovementRow";
import NetProfitDetails from "@/pages/netprofitdetails/NetProfitDetails";
import * as companyContext from "@/contexts/CompanyContext";
import * as currencyContext from "@/contexts/CurrencyContext";

// A spy on the real context module (no vi.mock) supplies the selected company.
vi.spyOn(companyContext, "useCompany").mockImplementation(
  () => ({ selectedCompany: state.company }) as ReturnType<typeof companyContext.useCompany>
);

vi.spyOn(currencyContext, "useCurrencyContext").mockImplementation(
  () =>
    ({
      formatAmount: (value: number) => String(value),
      formatHistoricalBaseAmount: (value: unknown) => String(value),
    }) as ReturnType<typeof currencyContext.useCurrencyContext>
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  state.stockAdjustmentNet = undefined;
  state.gcPayable = 0;
  state.fromDate = undefined;
  state.toDate = undefined;
});

function show(company: Partial<Company>, me: Record<string, unknown>) {
  state.company = company;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["/api/auth/me"], { id: "u1", ...me });
  render(
    <QueryClientProvider client={client}>
      <NetProfitDetails />
    </QueryClientProvider>
  );
}

const reconciliation = () => screen.queryByTestId("operating-reconciliation");
const equity = () => screen.queryByText("Partner Capital / Equity");

describe("Net Position details visibility", () => {
  it.each([-8.97, 8.97, 0])("hides the %s stock adjustment without changing either total", (amount) => {
    state.stockAdjustmentNet = amount;
    show({ id: 1, role: "Admin" }, { role: "Admin" });
    expect(screen.queryByTestId("stock-adjustment-net-position")).toBeNull();
    expect(within(screen.getByTestId("card-assets")).getByText("Total Assets").parentElement).toHaveTextContent("100");
    expect(
      within(screen.getByTestId("card-liabilities")).getByText("Total Liabilities").parentElement
    ).toHaveTextContent("40");
    expect(screen.getByTestId("custom-net-position-total")).toHaveTextContent("60");
  });

  it("hides the Beira historical stock adjustment memo without changing either total", () => {
    show({ id: 7, companyType: "erp", role: "Admin" }, { role: "Admin" });
    expect(screen.queryByTestId("stock-adjustment-net-position")).toBeNull();
    expect(within(screen.getByTestId("card-assets")).getByText("Total Assets").parentElement).toHaveTextContent("100");
    expect(
      within(screen.getByTestId("card-liabilities")).getByText("Total Liabilities").parentElement
    ).toHaveTextContent("40");
  });

  it("expands and collapses both sets of groups without changing totals or disabling individual toggles", () => {
    show({ id: 1, role: "Admin" }, { role: "Admin" });
    const assets = within(screen.getByTestId("card-assets"));
    const liabilities = within(screen.getByTestId("card-liabilities"));
    const controls = within(screen.getByRole("group", { name: "Net Position group controls" }));
    expect(assets.queryByText("Customer asset")).toBeNull();
    expect(liabilities.queryByText("Customer liability")).toBeNull();
    fireEvent.click(controls.getByRole("button", { name: "Show All" }));
    expect(assets.getByText("Customer asset")).toBeVisible();
    expect(liabilities.getByText("Customer liability")).toBeVisible();
    fireEvent.click(assets.getByTestId("button-category-customers"));
    expect(assets.queryByText("Customer asset")).toBeNull();
    expect(liabilities.getByText("Customer liability")).toBeVisible();
    fireEvent.click(controls.getByRole("button", { name: "Show All" }));
    expect(assets.getByText("Customer asset")).toBeVisible();
    fireEvent.click(controls.getByRole("button", { name: "Hide All" }));
    expect(assets.queryByText("Customer asset")).toBeNull();
    expect(liabilities.queryByText("Customer liability")).toBeNull();
    expect(assets.getByText("Total Assets")).toBeVisible();
    expect(liabilities.getByText("Total Liabilities")).toBeVisible();
  });

  it("shows the operating reconciliation only for the effective Developer role", () => {
    show({ id: 1, role: "Admin" }, { role: "Admin", currentRole: "Developer" });
    expect(reconciliation()).not.toBeNull();
    expect(state.reportOptions).toHaveBeenLastCalledWith(1, true, true);
    cleanup();

    show({ id: 1, role: "Developer" }, { role: "Developer", currentRole: "Admin" });
    expect(reconciliation()).toBeNull();
    expect(state.reportOptions).toHaveBeenLastCalledWith(1, false, true);
    cleanup();

    show({ id: 1, role: "Developer" }, { role: "Admin" });
    expect(reconciliation()).not.toBeNull();
    cleanup();

    show({ id: 1, role: "Owner" }, { role: "Owner" });
    expect(reconciliation()).toBeNull();
  });

  it("waits for the effective session role before enabling any report request", async () => {
    state.company = { id: 17, role: "Developer" };
    const me = Promise.withResolvers<{ id: string; currentRole: string }>();
    const client = new QueryClient({ defaultOptions: { queries: { queryFn: () => me.promise, retry: false } } });
    state.reportOptions.mockClear();
    render(
      <QueryClientProvider client={client}>
        <NetProfitDetails />
      </QueryClientProvider>
    );
    expect(state.reportOptions.mock.calls.every(([, , ready]) => ready === false)).toBe(true);
    me.resolve({ id: "u1", currentRole: "Admin" });
    await waitFor(() => expect(state.reportOptions).toHaveBeenLastCalledWith(17, false, true));
    expect(state.reportOptions.mock.calls.filter(([, , ready]) => ready).every(([, reconcile]) => !reconcile)).toBe(
      true
    );
  });

  it("shows today’s Sales Report profit separately from the current balance for any ERP company", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 9, 12, 0, 0));
    const fetch = vi.fn().mockResolvedValue(
      Response.json({
        totals: { totalSales: 16910, totalCost: 14933.68, costProfit: 1976.32 },
      })
    );
    vi.stubGlobal("fetch", fetch);
    try {
      show({ id: 1, role: "Admin", companyType: "erp" }, { role: "Admin" });
      const sales = await screen.findByTestId("erp-net-position-sales-profit");
      expect(sales).toHaveTextContent("1976.32");
      expect(sales).toHaveTextContent("Net Position shows balance-sheet balances");
      const request = fetch.mock.calls.find(([url]) => String(url).includes("/api/sales-report/summary"));
      const url = new URL(String(request?.[0]), "https://erp.test");
      expect(url.pathname).toBe("/api/sales-report/summary");
      expect(url.searchParams.get("startDate")).toBe("2026-12-09");
      expect(url.searchParams.get("endDate")).toBe("2026-12-09");
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads the selected period for another ERP company, including zero profit", async () => {
    state.fromDate = "2026-12-01";
    state.toDate = "2026-12-08";
    const fetch = vi.fn((url: string) =>
      Promise.resolve(
        Response.json(
          url.includes("/indirect-expenses")
            ? { accounts: [], total: 0 }
            : { totals: { totalSales: 0, totalCost: 0, costProfit: 0 } }
        )
      )
    );
    vi.stubGlobal("fetch", fetch);
    show({ id: 19, role: "Admin", companyType: "erp" }, { role: "Admin" });
    fireEvent.click(screen.getByText("Reconcile profit to Net Position"));
    const sales = await screen.findByTestId("erp-net-position-sales-profit");
    expect(sales).toHaveTextContent("Sales Cost Profit for the selected period");
    const url = new URL(
      String(fetch.mock.calls.find(([path]) => String(path).includes("/api/sales-report/summary"))?.[0]),
      "https://erp.test"
    );
    expect(url.searchParams.get("startDate")).toBe("2026-12-01");
    expect(url.searchParams.get("endDate")).toBe("2026-12-08");
  });

  it.each([
    ["-9.28", "liability", "-$9.28", "text-destructive-soft-foreground"],
    ["9.28", "asset", "+$9.28", "text-success-soft-foreground"],
    ["0.00", "neutral", "$0.00", null],
    [null, "neutral", null, null],
  ])("places a %s inventory impact on the %s side, outside both totals", async (netEffectUsd, side, amount, color) => {
    const fetch = vi.fn((url: string) =>
      Promise.resolve(
        url.includes("inventoryReconciliation=1")
          ? Response.json({
              companyId: 1,
              day: "2026-12-09",
              status: "available",
              netEffectUsd,
              rows:
                netEffectUsd != null
                  ? [
                      {
                        id: "s1",
                        kind: "sale",
                        effectUsd: "96.76",
                        code: "GR1472",
                        name: "Skirt",
                        location: "Hadi 3",
                        reference: "SV-308",
                      },
                      {
                        id: "r1",
                        kind: "receipt",
                        effectUsd: "-106.04",
                        code: "HMD12086",
                        name: "Pant",
                        location: "Hadi 2",
                        reference: "BMOU6971448",
                      },
                    ]
                  : [],
            })
          : Response.json({})
      )
    );
    vi.stubGlobal("fetch", fetch);
    show({ id: 1, role: "Admin", companyType: "erp" }, { role: "Admin" });
    await screen.findByText("2026-12-09");
    const view = screen.getByTestId("erp-inventory-shortage-ledger");
    expect(view).toHaveAttribute("data-side", side);
    expect(screen.getAllByTestId("erp-inventory-shortage-ledger")).toHaveLength(1);
    const assets = screen.getByTestId("card-assets");
    const liabilities = screen.getByTestId("card-liabilities");
    expect(assets).toHaveTextContent("100");
    expect(liabilities).toHaveTextContent("40");
    if (side === "neutral") {
      expect(assets).not.toContainElement(view);
      expect(liabilities).not.toContainElement(view);
    } else {
      const panel = side === "asset" ? assets : liabilities;
      const other = side === "asset" ? liabilities : assets;
      expect(panel).toContainElement(view);
      expect(other).not.toContainElement(view);
      const total = screen.getByText(side === "asset" ? "Total Assets" : "Total Liabilities");
      expect(view.nextElementSibling).toBe(total.parentElement);
      expect(screen.queryByTestId("gc-lshi-movement")).toBeNull();
      expect(view.previousElementSibling).toHaveTextContent("Customers");
    }
    expect(view).not.toHaveAttribute("open");
    if (amount) {
      const summary = view.querySelector("summary");
      expect(summary).toHaveTextContent(amount);
      if (color) expect(summary?.querySelector(".tabular-nums")).toHaveClass(color);
    }
    expect(view).toHaveTextContent("Not included in either total");
  });

  it("shows Partner Capital / Equity only for a supplier-partner company", () => {
    show({ id: 1, role: "Admin", companyType: "supplier_partner" }, { role: "Admin" });
    expect(equity()).not.toBeNull();
    cleanup();

    const companyTypes: (Company["companyType"] | undefined)[] = ["erp", "factory", undefined];
    for (const companyType of companyTypes) {
      show({ id: 1, role: "Admin", companyType }, { role: "Admin" });
      expect(equity(), String(companyType)).toBeNull();
      if (companyType !== "erp") expect(screen.queryByTestId("erp-net-position-sales-profit")).toBeNull();
      cleanup();
    }
  });
});

describe("GC–LSHI movement in Net Position", () => {
  it("uses the server-included GC payable without adding the stock loss", async () => {
    state.stockAdjustmentNet = -8.97;
    state.gcPayable = 300;
    state.toDate = "2026-12-10";
    const requests = vi.fn(async (_request: string) => Response.json({}));
    vi.stubGlobal("fetch", requests);
    show({ id: 1, role: "Admin", companyType: "erp" }, { role: "Admin" });
    const card = screen.getByTestId("card-liabilities");
    const group = within(card).getByTestId("button-category-intercompany");
    expect(group).toHaveTextContent("300");
    fireEvent.click(group);
    expect(within(card).getAllByText("GC–LSHI Movement")).toHaveLength(1);
    expect(screen.queryByTestId("gc-lshi-movement")).toBeNull();
    expect(requests.mock.calls.some(([url]) => String(url).includes("gc-lshi-movement"))).toBe(false);
    const panel = within(screen.getByTestId("card-liabilities"));
    expect(panel.getByText("Total Liabilities").parentElement).toHaveTextContent("340");
    expect(screen.getByTestId("custom-net-position-liabilities-total")).toHaveTextContent("340");
    expect(screen.getByTestId("custom-net-position-total")).toHaveTextContent("-240");
  });

  it("links to the source voucher when rendering the standalone movement details", async () => {
    function Movement() {
      const { result, isPending } = useGcLshiMovement(1, true, "2026-12-10");
      return <GcLshiMovementRow result={result} isPending={isPending} />;
    }
    const fetch = vi.fn(async (request: string) => {
      const url = new URL(request, "https://erp.test");
      if (url.pathname !== "/api/stats/net-position/gc-lshi-movement") return Response.json({});
      expect(url.searchParams.get("asOf")).toBe("2026-12-10");
      expect(url.searchParams.get("expectedCompany")).toBe("1");
      return Response.json({
        companyId: 1,
        startDate: "2026-12-09",
        asOf: "2026-12-10",
        netPayableUsd: 300,
        count: 1,
        vouchers: [
          { id: 123, number: "GC-CASH-123", date: "2026-12-09", description: "Cash received", movementUsd: 300 },
        ],
      });
    });
    vi.stubGlobal("fetch", fetch);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Movement />
      </QueryClientProvider>
    );
    const row = await screen.findByTestId("gc-lshi-movement");
    await waitFor(() => expect(row).toHaveTextContent("$300.00 owed"));
    expect(row).toHaveTextContent("Included in Net Position totals");
    expect(screen.getAllByTestId("gc-lshi-movement")).toHaveLength(1);
    expect(screen.getByText("GC-CASH-123")).toHaveAttribute("href", "/voucher-detail/123");
  });

  it("does not request the Lubumbashi movement in another company", async () => {
    const fetch = vi.fn(async (_request: string) => Response.json({}));
    vi.stubGlobal("fetch", fetch);
    show({ id: 19, role: "Admin", companyType: "erp" }, { role: "Admin" });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(fetch.mock.calls.some(([url]) => String(url).includes("gc-lshi-movement"))).toBe(false);
    expect(screen.queryByTestId("gc-lshi-movement")).toBeNull();
  });
});
