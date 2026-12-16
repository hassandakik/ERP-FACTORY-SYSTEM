import { screen } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "../../testCurrencyProvider";
import { ProductionExperimentalRate } from "@/pages/factory/dailyproductionreport/components/ProductionExperimentalRate";
import { REPORT, openOverview } from "./productionOverviewFixtures";

describe("Production experimental rate", () => {
  it("keeps the experimental rate off the selling overview", async () => {
    openOverview();
    await screen.findByTestId("card-bales-produced");
    expect(screen.queryByTestId("text-production-experimental-rate")).toBeNull();
  });

  it("preserves both internal calculations independently of the overview", () => {
    const { rerender } = render(<ProductionExperimentalRate data={{ ...REPORT, valuationMode: "cost" }} />);
    const rate = screen.getByTestId("text-production-experimental-rate");
    expect(rate).toHaveTextContent("$1.3964");
    expect(rate).toHaveAccessibleName(/Cost Value.*3,900/);
    rerender(
      <ProductionExperimentalRate data={{ ...REPORT, production: { ...REPORT.production, totalValue: 6000 } }} />
    );
    expect(rate).toHaveTextContent("$2.1205");
    expect(rate).toHaveAccessibleName(/Selling Value.*6,000/);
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
