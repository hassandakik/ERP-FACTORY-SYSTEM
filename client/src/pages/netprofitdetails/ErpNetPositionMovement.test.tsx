import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NetProfitData } from "../NetProfitDetailsTypes";
import { ErpNetPositionMovement } from "./ErpNetPositionMovement";
import { NetPositionCalculationEvidence } from "./NetPositionCalculationEvidence";

vi.mock("@/contexts/ApplicationLanguageContext", () => ({ useApplicationLanguageCode: () => "en" }));

const side = { total: 0, accounts: [], breakdown: [] };
const report: NetProfitData = {
  totalIncome: 0,
  totalExpenses: 0,
  netProfit: 0,
  netPositionLabel: "",
  netPosition: 10,
  incomeTotal: 0,
  expensesTotal: 0,
  forUsTotal: 5,
  onUsTotal: -5,
  periodBalances: { opening: 20, closing: 30 },
  notInLedger: { label: "Not in ledger", total: -3420, lines: [] },
  income: side,
  expenses: side,
  forUs: { ...side, accounts: [{ name: "Cash", code: "CSH", category: "Cash", value: 5 }] },
  onUs: { ...side, accounts: [{ name: "Supplier", code: "S", category: "Supplier", value: -5 }] },
};
const formatAmount = (n: number | string | null | undefined) => String(n);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Explain calculation", () => {
  it("opens the existing Today filter from a current balance and hides the excluded memo", () => {
    const onToday = vi.fn();
    const current = { ...report, periodBalances: undefined };
    render(
      <NetPositionCalculationEvidence
        data={current}
        formatAmount={formatAmount}
        open
        movement={<ErpNetPositionMovement companyId={1} data={current} onToday={onToday} formatAmount={formatAmount} />}
      />
    );
    expect(screen.queryByText(/not in ledger/i)).not.toBeInTheDocument();
    expect(screen.queryByText("-3420")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show today’s movement" }));
    expect(onToday).toHaveBeenCalledOnce();
  });

  it("renders dated sales and signed liability decreases with no posting", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(Response.json({ totals: { totalSales: 50, totalCost: 40, costProfit: 10 } }));
    vi.stubGlobal("fetch", fetch);
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <ErpNetPositionMovement
          companyId={1}
          data={report}
          fromDate="2026-12-10"
          toDate="2026-12-10"
          formatAmount={formatAmount}
          onToday={() => {}}
        />
      </QueryClientProvider>
    );
    expect(await screen.findByText("Profit after posted expenses")).toBeInTheDocument();
    const supplier = screen.getByText("Supplier", { exact: false });
    expect(within(supplier.closest("div")!).getByText("+5")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0][0]).toContain("startDate=2026-12-10&endDate=2026-12-10");
  });
});
