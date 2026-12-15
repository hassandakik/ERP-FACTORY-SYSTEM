/**
 * The daily production report's fourth KPI, rendered: one Balance on Table
 * card holds the overall as-of balance (weight, cumulative rate, value) and
 * the selected period's balance (weight, period batch rate, value, with a
 * drawdown marked as a decrease); with costs hidden only the weights remain.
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
  valuationMode: "cost",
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
      valuationMode="cost"
    />
  );
}

afterEach(() => cleanup());

describe("Balance on Table KPI", () => {
  it("shows the overall and period balances in one card, with the drawdown marked", () => {
    mount(false);
    const card = screen.getByTestId("card-balance-on-table");
    const overall = within(card).getByTestId("section-overall-balance-on-table");
    expect(overall).toHaveTextContent(/Weight\s*400/);
    expect(overall).toHaveTextContent("Cumulative Rate");
    const period = within(card).getByTestId("card-filtered-balance-on-table");
    expect(period).toHaveTextContent(/Weight\s*300/);
    expect(period).toHaveTextContent("Period Batch Rate");
    expect(within(period).getByText("$180")).toBeInTheDocument();
    expect(within(period).getByTitle("decrease")).toBeInTheDocument();
    expect(period).toHaveTextContent("2026-01-05 – 2026-01-06");
    // The four KPI cards stay one row; the period balance is inside the fourth card.
    expect(screen.getAllByTestId(/^card-/).filter((el) => el.parentElement === card.parentElement)).toHaveLength(4);
  });

  it("keeps only the weights when costs are hidden", () => {
    mount(true);
    const card = screen.getByTestId("card-balance-on-table");
    expect(card).not.toHaveTextContent("Cumulative Rate");
    expect(card).not.toHaveTextContent("Period Batch Rate");
    expect(card).not.toHaveTextContent(/Value/);
    expect(within(card).getByTestId("card-filtered-balance-on-table")).toHaveTextContent(/Weight\s*300/);
  });

  it("adds the display-only Running Rate only when the server sends it", () => {
    mount(false);
    expect(screen.queryByTestId("running-balance-on-table")).not.toBeInTheDocument();
    cleanup();

    mount(false, { runningTableBalance: { weightKg: 400, costPerKg: 0.5222222222, value: 208.89 } });
    const running = screen.getByTestId("running-balance-on-table");
    expect(running).toHaveTextContent("Running Rate (display only)");
    expect(running).toHaveTextContent(/0\.52/);
    // The published Cumulative Rate and Value are unchanged.
    const overall = screen.getByTestId("section-overall-balance-on-table");
    expect(within(overall).getByText("$206.67")).toBeInTheDocument();
    cleanup();

    mount(false, { runningTableBalance: null });
    expect(screen.getByTestId("running-balance-on-table")).toHaveTextContent(/Running Rate \(display only\)\s*—/);
  });
});
