import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as renderTree, screen } from "@testing-library/react";
import type { ContextType, ReactElement } from "react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import { CurrencyContext } from "@/contexts/CurrencyContextValueProvider";
import { ErpNetPositionSalesProfit } from "./ErpNetPositionSalesProfit";

// The report reads go through the app's real query function; only the network
// answers come from getReport, keyed by the requested URL.
const getReport = vi.fn();
beforeAll(() =>
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return new Response(JSON.stringify(await getReport(url)), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  })
);
afterAll(() => vi.unstubAllGlobals());

const currency = { formatHistoricalBaseAmount: (value: number) => value.toFixed(2) } as unknown as NonNullable<
  ContextType<typeof CurrencyContext>
>;
const render = (tree: ReactElement) =>
  renderTree(<CurrencyContext.Provider value={currency}>{tree}</CurrencyContext.Provider>);

it("shows the signed difference using the same dates and Analytics expense adjustments", async () => {
  getReport.mockImplementation((url: string) =>
    url.includes("/sales-report/")
      ? { totals: { totalSales: 130, totalCost: 30, costProfit: 100 } }
      : {
          total: 22,
          accounts: [{ code: "INVENTORY", balance: 2 }],
          stockMixing: { voucherCount: 1, netExpense: 5 },
        }
  );

  render(
    <QueryClientProvider client={new QueryClient()}>
      <ErpNetPositionSalesProfit
        companyId={2}
        fromDate="2026-12-01"
        toDate="2026-12-11"
        reconciliation={{ whatWeHave: 15, whatWeOwe: 25, opening: 50, closing: 40 }}
      />
    </QueryClientProvider>
  );

  expect(await screen.findByText("-85.00")).toBeInTheDocument();
  expect(screen.getByText("75.00")).toBeInTheDocument();
  expect(screen.getByText("Indirect expenses").nextElementSibling).toHaveTextContent("25.00");
  expect(screen.getByText("Net Position at the start")).toBeInTheDocument();
  expect(screen.getByText("Net Position at the end")).toBeInTheDocument();
  expect(screen.getByText("Other amounts still to break down")).toBeInTheDocument();
  expect(getReport).toHaveBeenCalledWith(
    expect.stringContaining("indirect-expenses?startDate=2026-12-01&endDate=2026-12-11&includeStockMixing=1")
  );
  expect(getReport).toHaveBeenCalledWith(expect.stringContaining("summary?startDate=2026-12-01&endDate=2026-12-11"));
});

it.each([
  [undefined, "includeStockMixing=1", "All-Time Sales Cost Profit"],
  ["2026-12-11", "endDate=2026-12-11&includeStockMixing=1", "Sales Cost Profit for the selected period"],
])("compares cumulative activity through %s with the closing balance", async (toDate, expenseParams, heading) => {
  getReport.mockClear();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ErpNetPositionSalesProfit companyId={2} toDate={toDate} reconciliation={{ whatWeHave: 150, whatWeOwe: 40 }} />
    </QueryClientProvider>
  );

  expect(await screen.findByText("+35.00")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
  expect(screen.getByText("Net Position balance")).toBeInTheDocument();
  expect(getReport).toHaveBeenCalledWith(expect.stringContaining("indirect-expenses?" + expenseParams));
  expect(getReport.mock.calls.every(([url]) => !url.includes("startDate="))).toBe(true);
});

it("enables a new ERP company by default and excludes the deferred workspaces", () => {
  expect(showsErpPositionComparison({ id: 100, name: "New ERP company", companyType: "erp" })).toBe(true);
  expect(showsErpPositionComparison({ id: 100, name: " Kinshasa ", companyType: "erp" })).toBe(false);
  expect(showsErpPositionComparison({ id: 1, name: "Lubumbashi", companyType: "erp" })).toBe(false);
  for (const companyType of ["supplier_partner", "properties", "retail", "factory"]) {
    expect(showsErpPositionComparison({ id: 100, name: "Other company", companyType })).toBe(false);
  }
});

it("uses the Beira opening and stock cost evidence once when bridging to Net Position", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ErpNetPositionSalesProfit
        companyId={7}
        reconciliation={{
          whatWeHave: 150,
          whatWeOwe: 40,
          assets: [{ name: "Inventory", value: 40 }],
          beiraBasis: { opening: 17, purchaseAndDutyCost: 50, supplierReclassification: -7 },
          historicalStockDifference: 9,
          auditedStockDifferences: [{ label: "Already part of stock value", value: 2 }],
        }}
      />
    </QueryClientProvider>
  );

  expect(await screen.findByText("Net opening balances")).toBeInTheDocument();
  expect(screen.getByText("Opening Balance Net Position").nextElementSibling).toHaveTextContent("30.00");
  expect(screen.getByText("Remaining difference").nextElementSibling).toHaveTextContent("0.00");
  expect(screen.getByText("Purchases reclassified to supplier clearing").nextElementSibling).toHaveTextContent("-7.00");
  expect(screen.getByText("Stock and purchase-cost difference").nextElementSibling).toHaveTextContent("20.00");
  expect(screen.queryByText("Other amounts still to break down")).not.toBeInTheDocument();
  expect(screen.queryByText("Already part of stock value")).not.toBeInTheDocument();
});

it("shows Zambia's verified income, FX and posted sales bridge without a balancing plug", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ErpNetPositionSalesProfit
        companyId={19}
        reconciliation={{
          whatWeHave: 150,
          whatWeOwe: 80,
          zambiaAdjustments: { accessCash: 20, unrealizedFx: -25.02, postedSales: 130.02 },
        }}
      />
    </QueryClientProvider>
  );

  expect(await screen.findByLabelText("Zambia Net Position comparison")).toHaveTextContent("100.00 − 30.00 = 70.00");
  expect(screen.getByText("Posted sales compared with Sales Report").nextElementSibling).toHaveTextContent("0.02");
  expect(screen.queryByText("Remaining difference")).not.toBeInTheDocument();
});

it.each([
  [71, "0.00"],
  [73, "2.00"],
])("keeps the Mali FX and historical amounts independent of the closing total", async (netPosition, remaining) => {
  getReport.mockImplementation((url: string) =>
    url.includes("/sales-report/")
      ? { totals: { totalSales: 130, totalCost: 30, costProfit: 100 } }
      : {
          total: 20,
          accounts: [{ id: 8, name: "FX Revaluation", code: "FX-REVALUATION", balance: 6 }],
          stockMixing: { voucherCount: 1, netExpense: 5 },
        }
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ErpNetPositionSalesProfit
        companyId={9}
        reconciliation={{
          whatWeHave: netPosition,
          whatWeOwe: 0,
          assets: [{ name: "Inventory", value: 40 }],
          mali: { ledgerBasis: 51 },
        }}
      />
    </QueryClientProvider>
  );
  expect((await screen.findByText("Opening Balance Net Position")).nextElementSibling).toHaveTextContent("-4.00");
  expect(screen.getByText("FX loss already included in indirect expenses").nextElementSibling).toHaveTextContent(
    "6.00"
  );
  expect(screen.getByText("Remaining difference").nextElementSibling).toHaveTextContent(remaining);
});

it.each([
  [undefined, 87, "0.00"],
  ["2026-12-01", 90, "3.00"],
])("explains Jnah's posted income and returns for the selected period", async (fromDate, position, remaining) => {
  getReport.mockImplementation((url: string) =>
    url.includes("/sales-report/")
      ? { totals: { totalSales: 150, totalCost: 30, costProfit: 120 } }
      : { total: 20, accounts: [], stockMixing: { voucherCount: 1, netExpense: 6 } }
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ErpNetPositionSalesProfit
        companyId={17}
        fromDate={fromDate}
        reconciliation={{
          whatWeHave: position,
          whatWeOwe: 0,
          jnahIncome: { accessMoney: 3, salesReturns: -10 },
        }}
      />
    </QueryClientProvider>
  );
  expect((await screen.findByText("Access Money income")).nextElementSibling).toHaveTextContent("3.00");
  expect(screen.getByText("Sales returns and allowances").nextElementSibling).toHaveTextContent("-10.00");
  expect(screen.getByText("Remaining difference").nextElementSibling).toHaveTextContent(remaining);
});

it("reports the outstanding Kinshasa difference after identified adjustments", async () => {
  getReport.mockImplementation((url: string) =>
    url.includes("/sales-report/")
      ? { totals: { totalSales: 150, totalCost: 30, costProfit: 120 } }
      : { total: 20, accounts: [], stockMixing: { voucherCount: 1, netExpense: 6 } }
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ErpNetPositionSalesProfit
        companyId={8}
        reconciliation={{
          whatWeHave: 130,
          whatWeOwe: 10,
          kinshasa: { accessCash: 3, salesReturns: -10, postedSales: 155, exactCost: 32 },
        }}
      />
    </QueryClientProvider>
  );
  expect((await screen.findByText("Recorded versus exact sales cost")).nextElementSibling).toHaveTextContent("-2.00");
  expect(screen.getByText("Opening Net Position Balance").nextElementSibling).toHaveTextContent("30.00");
});
