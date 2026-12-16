import { screen, waitFor } from "@testing-library/react";
import { REPORT, openOverview } from "./productionOverviewFixtures";

describe("Production experimental rate", () => {
  it("switches valuation without exposing the experimental rate", async () => {
    const page = openOverview({
      report: (query) => {
        const selling = query.get("valuationMode") === "selling";
        return {
          ...REPORT,
          valuationMode: selling ? "selling" : "cost",
          summary: { ...REPORT.summary, productionValue: selling ? 6000 : 3900 },
          production: { ...REPORT.production, totalValue: selling ? 6000 : 3900 },
          filteredBalanceOnTable: { ...REPORT.filteredBalanceOnTable, costPerKg: 1.5 },
          runningTableBalance: { weightKg: 400, costPerKg: 2, value: 800 },
        };
      },
    });
    const id = "text-production-experimental-rate";
    expect(await screen.findByTestId("text-production-value")).toHaveTextContent("$3,900");
    expect(screen.queryByTestId(id)).toBeNull();
    await page.user.click(screen.getByTestId("button-valuation-selling"));
    await waitFor(() => expect(screen.getByTestId("text-production-value")).toHaveTextContent("$6,000"));
    expect(screen.queryByTestId(id)).toBeNull();
    await page.user.click(screen.getByTestId("button-valuation-cost"));
    await waitFor(() => expect(screen.getByTestId("text-production-value")).toHaveTextContent("$3,900"));
    expect(screen.queryByTestId(id)).toBeNull();
  });

  it("keeps the experimental rate hidden for mixed waste and bale output", async () => {
    openOverview({
      report: {
        ...REPORT,
        production: { ...REPORT.production, totalWeightKg: 8474, totalValue: 11297 },
        wipersGarbage: { ...REPORT.wipersGarbage, totalWeightKg: 6484 },
        balanceOnTable: { ...REPORT.balanceOnTable, costPerKg: 0.6409624198 },
      },
    });
    await screen.findByTestId("text-production-value");
    expect(screen.queryByTestId("text-production-experimental-rate")).toBeNull();
    expect(screen.queryByText(/Experimental Rate/i)).toBeNull();
  });

  it("hides the experimental rate for zero combined output weight", async () => {
    openOverview({
      report: {
        ...REPORT,
        production: { ...REPORT.production, totalWeightKg: 0, totalValue: 0 },
        wipersGarbage: { ...REPORT.wipersGarbage, totalWeightKg: 0 },
      },
    });
    await screen.findByTestId("text-production-value");
    expect(screen.queryByTestId("text-production-experimental-rate")).toBeNull();
    expect(screen.queryByText(/Experimental Rate/i)).toBeNull();
  });

  it("does not reveal the calculation when costs are hidden", async () => {
    openOverview({ report: { ...REPORT, costsHidden: true } });
    await screen.findByTestId("card-category-pie");
    expect(screen.queryByTestId("text-production-experimental-rate")).toBeNull();
  });
});
