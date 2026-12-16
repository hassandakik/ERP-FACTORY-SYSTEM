import { ProductionExperimentalRate } from "@/pages/factory/dailyproductionreport/components/ProductionExperimentalRate";
import { renderWithTestUsdCurrency as render } from "../../testCurrencyProvider";
import { screen } from "@testing-library/react";
import { REPORT, openOverview } from "./productionOverviewFixtures";

describe("Production experimental rate", () => {
  it("uses the visible bale value for each valuation, the overall cumulative rate and combined output weight", async () => {
    const data = {
      ...REPORT,
      production: { ...REPORT.production, totalValue: 3900 },
      filteredBalanceOnTable: { ...REPORT.filteredBalanceOnTable, costPerKg: 1.5 },
      runningTableBalance: { weightKg: 400, costPerKg: 2, value: 800 },
    };
    const view = render(<ProductionExperimentalRate data={{ ...data, valuationMode: "cost" }} />);
    const id = "text-production-experimental-rate";
    const cost = await screen.findByTestId(id);
    expect(cost).toHaveTextContent("$1.3964");
    expect(cost).toHaveAccessibleName(/Cost Value.*3,900.*\+.*200\.5 kg.*0\.75\/kg.*2,700 kg.*1\.3964/);
    view.rerender(
      <ProductionExperimentalRate
        data={{ ...data, valuationMode: "selling", production: { ...data.production, totalValue: 6000 } }}
      />
    );
    expect(screen.getByTestId(id)).toHaveTextContent("$2.1205");
    expect(screen.getByTestId(id)).toHaveAccessibleName(/Selling Value.*6,000.*\+.*2\.1205/);
    view.rerender(<ProductionExperimentalRate data={{ ...data, valuationMode: "cost" }} />);
    expect(screen.getByTestId(id)).toHaveTextContent("$1.3964");
  });
  it("omits the experimental rate from the production overview", async () => {
    openOverview();
    await screen.findByTestId("card-category-pie");
    expect(screen.queryByTestId("text-production-experimental-rate")).toBeNull();
  });
  it("adds waste value at full cumulative-rate precision for the reported example", async () => {
    render(
      <ProductionExperimentalRate
        data={{
          ...REPORT,
          production: { ...REPORT.production, totalWeightKg: 8474, totalValue: 11297 },
          wipersGarbage: { ...REPORT.wipersGarbage, totalWeightKg: 6484 },
          balanceOnTable: { ...REPORT.balanceOnTable, costPerKg: 0.6409624198 },
        }}
      />
    );
    const rate = await screen.findByTestId("text-production-experimental-rate");
    expect(rate).toHaveTextContent("$1.0331");
    expect(rate).toHaveAccessibleName(/11,297.*\+.*6,484 kg.*0\.6409624198\/kg.*8,474 kg.*1\.0331/);
  });

  it("shows an unavailable result for zero combined output weight", async () => {
    render(
      <ProductionExperimentalRate
        data={{
          ...REPORT,
          production: { ...REPORT.production, totalWeightKg: 0, totalValue: 0 },
          wipersGarbage: { ...REPORT.wipersGarbage, totalWeightKg: 0 },
        }}
      />
    );
    const rate = await screen.findByTestId("text-production-experimental-rate");
    expect(rate).toHaveTextContent("—");
    expect(rate).toHaveAccessibleName(/Calculation unavailable/);
  });

  it("does not reveal the calculation when costs are hidden", async () => {
    openOverview({ report: { ...REPORT, costsHidden: true } });
    await screen.findByTestId("card-category-pie");
    expect(screen.queryByTestId("text-production-experimental-rate")).toBeNull();
  });
});
