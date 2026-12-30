/**
 * The daily production report's two balance figures, rendered side by side:
 * the overall as-of balance (weight, cumulative rate, value) and the selected
 * period's balance (weight, period batch rate, value, with a drawdown marked
 * as a decrease); with costs hidden only the weights remain.
 */
import React from "react";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import { afterEach, describe, expect, it } from "vitest";

import { ProductionTabPanelSection } from "@/pages/factory/dailyproductionreport/components/ProductionTabPanelSection";

type ReportData = NonNullable<React.ComponentProps<typeof ProductionTabPanelSection>["data"]>;

const data: ReportData = {
  from: "2026-01-05",
  to: "2026-01-06",
  costsHidden: false,
  valuationMode: "selling",
  production: { totalBales: 10, totalWeightKg: 500, totalValue: 0, byProduct: [], byCategory: [] },
  wipersGarbage: {
    totalWipersQty: 0,
    totalWipersKg: 0,
    totalGarbageQty: 0,
    totalGarbageKg: 0,
    totalWeightKg: 0,
    totalValue: 0,
    rows: [],
    products: [],
  },
  rawMaterial: {
    totalBatches: 1,
    totalWeightKg: 200,
    totalCost: 120,
    blendedCostPerKg: 0.6,
    batches: [],
  },
  balanceOnTable: { weightKg: 400, costPerKg: 0.5166667, value: 206.67 },
  filteredBalanceOnTable: { weightKg: 300, netChangeKg: -300, direction: "decrease", costPerKg: 0.6, value: 180 },
  summary: {
    batchCost: 0,
    weightCost: 0,
    productionValue: 0,
    statusValue: 0,
    costValue: 0,
    sellingValue: 0,
    remainingMaterialValue: 206.67,
    consumedMaterialCost: 0,
    profitValue: 0,
    profitMarginPct: 0,
    missingSelectedPriceBales: 0,
    missingCostPriceBales: 0,
    missingSellingPriceBales: 0,
  },
  kgComparison: { producedKg: 500, mixedKg: 200, diffKg: 300, diffLabel: "more produced than mixed" },
};

function mount(costsHidden: boolean, extra: Partial<ReportData> = {}) {
  render(
    <ProductionTabPanelSection
      costsHidden={costsHidden}
      data={{ ...data, ...extra }}
      isLoading={false}
      isOwner
      valuationMode="selling"
    />
  );
}

afterEach(() => cleanup());

describe("Balance on Table KPI", () => {
  it("shows the overall and period balances side by side, with the drawdown marked", () => {
    mount(false);
    const overall = screen.getByTestId("card-balance-on-table");
    expect(within(overall).getByText("400 kg")).toBeInTheDocument();
    expect(overall).toHaveTextContent("Cumulative Rate");
    expect(within(overall).getByText("$206.67")).toBeInTheDocument();
    const period = screen.getByTestId("card-filtered-balance-on-table");
    expect(within(period).getByText("300 kg")).toBeInTheDocument();
    expect(period).toHaveTextContent("Period Batch Rate");
    expect(within(period).getByText("$180")).toBeInTheDocument();
    expect(within(period).getByTitle("decrease")).toBeInTheDocument();
    expect(period).toHaveTextContent("2026-01-05 – 2026-01-06");
    // The five figures share one row, with the period balance right after the overall one.
    expect(screen.getAllByTestId(/^card-/).filter((el) => el.parentElement === overall.parentElement)).toHaveLength(5);
    expect(overall.nextElementSibling).toBe(period);
  });

  it("keeps only the weights when costs are hidden", () => {
    mount(true);
    const overall = screen.getByTestId("card-balance-on-table");
    const period = screen.getByTestId("card-filtered-balance-on-table");
    expect(within(overall).getByText("400 kg")).toBeInTheDocument();
    expect(within(period).getByText("300 kg")).toBeInTheDocument();
    for (const figure of [overall, period]) {
      expect(figure).not.toHaveTextContent("Cumulative Rate");
      expect(figure).not.toHaveTextContent("Period Batch Rate");
      expect(figure).not.toHaveTextContent(/Value/);
      expect(figure).not.toHaveTextContent("$");
    }
  });

  it("omits the display-only Running Rate for all server responses", () => {
    mount(false);
    expect(screen.queryByTestId("running-balance-on-table")).not.toBeInTheDocument();
    cleanup();

    mount(false, { runningTableBalance: { weightKg: 400, costPerKg: 0.5222222222, value: 208.89 } });
    expect(screen.queryByTestId("running-balance-on-table")).toBeNull();
    expect(screen.queryByText(/Running Rate/)).not.toBeInTheDocument();
    // The published Cumulative Rate and Value are unchanged.
    const overall = screen.getByTestId("card-balance-on-table");
    expect(within(overall).getByText("$206.67")).toBeInTheDocument();
    cleanup();

    mount(false, { runningTableBalance: null });
    expect(screen.queryByTestId("running-balance-on-table")).toBeNull();
  });
});
