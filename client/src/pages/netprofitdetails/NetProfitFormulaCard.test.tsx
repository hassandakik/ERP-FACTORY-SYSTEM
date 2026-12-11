import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NetProfitFormulaCard } from "./NetProfitFormulaCard";
import type { NetProfitData } from "./NetProfitDetailsTypes";

describe("Net Position summary", () => {
  it("shows the three totals without rendering the Explain calculation panel", () => {
    const forUs = { total: 100, breakdown: [], accounts: [] };
    const onUs = { total: 40, breakdown: [], accounts: [] };
    const empty = { total: 0, breakdown: [], accounts: [] };
    const data: NetProfitData = {
      totalIncome: 0,
      totalExpenses: 0,
      netProfit: 0,
      forUs,
      onUs,
      income: empty,
      expenses: empty,
      netPosition: 60,
      netPositionLabel: "Net Position",
      forUsTotal: 100,
      onUsTotal: 40,
      incomeTotal: 0,
      expensesTotal: 0,
    };
    render(
      <NetProfitFormulaCard
        data={data}
        forUsTotal={100}
        onUsTotal={40}
        netPos={60}
        assetPct={71}
        isPositive
        showBalanceCalculation
        formatAmount={(value) => String(value)}
      />
    );
    expect(screen.queryByText("Explain calculation")).not.toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(screen.getByText("60")).toBeInTheDocument();
    expect(screen.getByTestId("net-position-balance-calculation")).toHaveTextContent("100 − 40 = 60");
    expect(screen.queryByTestId("net-position-calculation-evidence")).not.toBeInTheDocument();
  });
});
