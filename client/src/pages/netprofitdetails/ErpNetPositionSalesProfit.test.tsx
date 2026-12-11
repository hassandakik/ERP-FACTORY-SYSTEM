import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ErpNetPositionSalesProfit } from "./ErpNetPositionSalesProfit";

const { getReport } = vi.hoisted(() => ({ getReport: vi.fn() }));

vi.mock("@/contexts/CurrencyContext", () => ({
  useCurrencyContext: () => ({ formatHistoricalBaseAmount: (value: number) => value.toFixed(2) }),
}));

vi.mock("@/lib/queryClient", () => ({
  getQueryFn: () => ({ queryKey }: { queryKey: [string] }) => getReport(queryKey[0]),
}));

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
        reconciliation={{ netPosition: -10, includeStockMixing: true }}
      />
    </QueryClientProvider>
  );

  expect(await screen.findByText("-85.00")).toBeInTheDocument();
  expect(screen.getByText("75.00")).toBeInTheDocument();
  expect(screen.getByText("25.00")).toBeInTheDocument();
  expect(getReport).toHaveBeenCalledWith(expect.stringContaining(
    "indirect-expenses?startDate=2026-12-01&endDate=2026-12-11&includeStockMixing=1"
  ));
  expect(getReport).toHaveBeenCalledWith(expect.stringContaining(
    "summary?startDate=2026-12-01&endDate=2026-12-11"
  ));
});
