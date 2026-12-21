import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { CurrencyContextValueProvider } from "@/contexts/CurrencyContextValueProvider";
import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import { ErpNetPositionSalesProfit } from "./ErpNetPositionSalesProfit";

const getReport = vi.fn<(url: string) => unknown>();
const defaultReport = (url: string) =>
  url.includes("/sales-report/")
    ? { totals: { totalSales: 130, totalCost: 30, costProfit: 100 } }
    : {
        total: 22,
        accounts: [{ code: "INVENTORY", balance: 2 }],
        stockMixing: { voucherCount: 1, netExpense: 5 },
      };

beforeEach(() => {
  getReport.mockReset().mockImplementation(defaultReport);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return Response.json(getReport(url));
  });
});
afterEach(() => vi.restoreAllMocks());

// Use the real provider and request pipeline. A fixed-decimal display fixture
// isolates the signed report arithmetic from currency-symbol presentation.
function ReportTestProviders({ children }: { children: ReactNode }) {
  const format = (value: number | string | null | undefined) => Number(value ?? 0).toFixed(2);
  return (
    <QueryClientProvider client={new QueryClient()}>
      <CurrencyContextValueProvider
        selectedCurrency="USD"
        setCurrency={() => undefined}
        toggleCurrency={() => undefined}
        exchangeRate={null}
        isLoadingRate={false}
        isLoadingCompany={false}
        baseCurrency="USD"
        displayCurrency={null}
        isMultiCurrency={false}
        hasExchangeRate={true}
        formatAmount={format}
        formatAmountRaw={format}
        formatCashAmount={format}
        formatTransactionAmount={format}
        formatHistoricalBaseAmount={format}
        formatCurrentCashTranslation={format}
        formatNewTransactionPreview={format}
        convertToDisplay={(value) => value}
        convertToUSD={(value) => value}
      >
        {children}
      </CurrencyContextValueProvider>
    </QueryClientProvider>
  );
}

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
    <ReportTestProviders>
      <ErpNetPositionSalesProfit
        companyId={2}
        fromDate="2026-12-01"
        toDate="2026-12-11"
        reconciliation={{ whatWeHave: 15, whatWeOwe: 25, opening: 50, closing: 40 }}
      />
    </ReportTestProviders>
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
    <ReportTestProviders>
      <ErpNetPositionSalesProfit companyId={2} toDate={toDate} reconciliation={{ whatWeHave: 150, whatWeOwe: 40 }} />
    </ReportTestProviders>
  );

  expect(await screen.findByText("+35.00")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
  expect(screen.getByText("Net Position balance")).toBeInTheDocument();
  expect(getReport).toHaveBeenCalledWith(expect.stringContaining("indirect-expenses?" + expenseParams));
  expect(getReport.mock.calls.every(([url]) => !url.includes("startDate="))).toBe(true);
});

it("enables a new ERP company by default and excludes the deferred workspaces", () => {
  expect(showsErpPositionComparison({ id: 100, name: "New ERP company", companyType: "erp" })).toBe(true);
  expect(showsErpPositionComparison({ id: 8, name: "Renamed subsidiary", companyType: "erp" })).toBe(false);
  expect(showsErpPositionComparison({ id: 100, name: " Kinshasa ", companyType: "erp" })).toBe(true);
  expect(showsErpPositionComparison({ id: 1, name: "Lubumbashi", companyType: "erp" })).toBe(false);
  for (const companyType of ["supplier_partner", "properties", "retail", "factory"]) {
    expect(showsErpPositionComparison({ id: 100, name: "Other company", companyType })).toBe(false);
  }
});

it("uses the Beira opening and stock cost evidence once when bridging to Net Position", async () => {
  render(
    <ReportTestProviders>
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
    </ReportTestProviders>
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
    <ReportTestProviders>
      <ErpNetPositionSalesProfit
        companyId={19}
        reconciliation={{
          whatWeHave: 150,
          whatWeOwe: 80,
          zambiaAdjustments: { accessCash: 20, unrealizedFx: -25.02, postedSales: 130.02 },
        }}
      />
    </ReportTestProviders>
  );

  expect(await screen.findByLabelText("Zambia Net Position comparison")).toHaveTextContent("100.02 − 30.02 = 70.00");
  expect(screen.getByText("Posted sales").nextElementSibling).toHaveTextContent("130.02");
  expect(screen.queryByText("Posted sales compared with Sales Report")).toBeNull();
  expect(screen.getByText("Remaining difference").nextElementSibling).toHaveTextContent("0.00");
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
    <ReportTestProviders>
      <ErpNetPositionSalesProfit
        companyId={9}
        reconciliation={{
          whatWeHave: netPosition,
          whatWeOwe: 0,
          assets: [{ name: "Inventory", value: 40 }],
          mali: { ledgerBasis: 51 },
        }}
      />
    </ReportTestProviders>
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
    <ReportTestProviders>
      <ErpNetPositionSalesProfit
        companyId={17}
        fromDate={fromDate}
        reconciliation={{
          whatWeHave: position,
          whatWeOwe: 0,
          jnahIncome: { accessMoney: 3, salesReturns: -10 },
        }}
      />
    </ReportTestProviders>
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
    <ReportTestProviders>
      <ErpNetPositionSalesProfit
        companyId={8}
        reconciliation={{
          whatWeHave: 130,
          whatWeOwe: 10,
          kinshasa: { accessCash: 3, salesReturns: -10, postedSales: 155, exactCost: 32 },
        }}
      />
    </ReportTestProviders>
  );
  expect((await screen.findByText("Recorded versus exact sales cost")).nextElementSibling).toHaveTextContent("-2.00");
  expect(screen.queryByText("Opening Balance Net Position")).toBeNull();
  expect(screen.getByText("Remaining difference").nextElementSibling).toHaveTextContent("30.00");
});

it.each([
  [undefined, 130, 20, 16],
  ["2026-01-02", 110, 0, 16],
  [undefined, 131, 20, 17],
] as const)(
  "keeps Kinshasa openings independent of the reported position (%s, %s)",
  async (fromDate, position, stock, residual) => {
    getReport.mockImplementation((url: string) =>
      url.includes("/sales-report/")
        ? { totals: { totalSales: 150, totalCost: 30, costProfit: 120 } }
        : { total: 20, accounts: [], stockMixing: { voucherCount: 1, netExpense: 6 } }
    );
    render(
      <ReportTestProviders>
        <ErpNetPositionSalesProfit
          companyId={8}
          fromDate={fromDate}
          reconciliation={{
            whatWeHave: position,
            whatWeOwe: 0,
            assets: [{ name: "Inventory", value: stock + 4 }],
            kinshasa: {
              accessCash: 0,
              salesReturns: 0,
              postedSales: 150,
              exactCost: 30,
              basis: { stock, accounts: 0, landed: 38, controls: 3, imbalance: 1 },
            },
          }}
        />
      </ReportTestProviders>
    );
    expect((await screen.findByText("Remaining difference")).nextElementSibling).toHaveTextContent(`${residual}.00`);
    // Management expenses include 20 operating plus 6 mixing. The bridge restores the 6 once.
    expect(screen.getByText("Profit after indirect expenses").nextElementSibling).toHaveTextContent("94.00");
    expect(screen.getByText("Stock mixing already reflected in inventory").nextElementSibling).toHaveTextContent(
      "6.00"
    );
    const details = screen.getByText("Show the amounts behind this calculation").closest("details");
    expect(details).not.toHaveAttribute("open");
    expect(details).toContainElement(screen.getByText("Voucher debits minus credits"));
    if (fromDate) {
      expect(screen.queryByText("Opening Balance Net Position")).toBeNull();
      expect(screen.getByText("Other adjustments for the period").nextElementSibling).toHaveTextContent("-6.00");
    } else {
      expect(screen.getByText("Opening Balance Net Position").nextElementSibling).toHaveTextContent("14.00");
      expect(details).toContainElement(screen.getByText("Opening stock"));
    }
  }
);

it("requests today's sales separately when the card has no balance comparison", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 12));
  try {
    render(
      <ReportTestProviders>
        <ErpNetPositionSalesProfit companyId={1} />
      </ReportTestProviders>
    );
    const card = await screen.findByTestId("erp-net-position-sales-profit");
    expect(card).toHaveTextContent("Today’s Sales Cost Profit");
    expect(card).toHaveTextContent("Net Position shows balance-sheet balances");
    expect(getReport).toHaveBeenCalledWith(expect.stringContaining("summary?startDate=2026-12-16&endDate=2026-12-16"));
  } finally {
    vi.useRealTimers();
  }
});
