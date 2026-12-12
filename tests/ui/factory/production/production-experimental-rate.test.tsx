import { screen, waitFor, within } from "@testing-library/react";
import { REPORT, openOverview } from "./productionOverviewFixtures";

describe("Production experimental rate", () => {
  it("uses the visible bale value for each valuation, the overall cumulative rate and combined output weight", async () => {
    const page = openOverview({
      report: (query) => {
        const selling = query.get("valuationMode") === "selling";
        return {
          ...REPORT,
          valuationMode: selling ? "selling" : "cost",
          production: { ...REPORT.production, totalValue: selling ? 6000 : 3900 },
          filteredBalanceOnTable: { ...REPORT.filteredBalanceOnTable, costPerKg: 1.5 },
          runningTableBalance: { weightKg: 400, costPerKg: 2, value: 800 },
        };
      },
    });
    const id = "text-production-experimental-rate";
    const cost = await screen.findByTestId(id);
    expect(cost).toHaveTextContent("$1.3964");
    expect(cost).toHaveAccessibleName(/Cost Value.*3,900.*\+.*200\.5 kg.*0\.75\/kg.*2,700 kg.*1\.3964/);
    expect(within(screen.getByTestId("card-bales-produced")).getByTestId(id)).toBe(cost);

    await page.user.click(screen.getByTestId("button-valuation-selling"));
    await waitFor(() => expect(screen.getByTestId(id)).toHaveTextContent("$2.1205"));
    expect(screen.getByTestId(id)).toHaveAccessibleName(/Selling Value.*6,000.*\+.*2\.1205/);

    await page.user.click(screen.getByTestId("button-valuation-cost"));
    await waitFor(() => expect(screen.getByTestId(id)).toHaveTextContent("$1.3964"));
    expect(screen.getByTestId(id)).toHaveAccessibleName(/Cost Value/);
  });

  it("adds waste value at full cumulative-rate precision for the reported example", async () => {
    openOverview({
      report: {
        ...REPORT,
        production: { ...REPORT.production, totalWeightKg: 8474, totalValue: 11297 },
        wipersGarbage: { ...REPORT.wipersGarbage, totalWeightKg: 6484 },
        balanceOnTable: { ...REPORT.balanceOnTable, costPerKg: 0.6409624198 },
      },
    });
    const rate = await screen.findByTestId("text-production-experimental-rate");
    expect(rate).toHaveTextContent("$1.0331");
    expect(rate).toHaveAccessibleName(/11,297.*\+.*6,484 kg.*0\.6409624198\/kg.*8,474 kg.*1\.0331/);
  });

  it("shows an unavailable result for zero combined output weight", async () => {
    openOverview({
      report: {
        ...REPORT,
        production: { ...REPORT.production, totalWeightKg: 0, totalValue: 0 },
        wipersGarbage: { ...REPORT.wipersGarbage, totalWeightKg: 0 },
      },
    });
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
