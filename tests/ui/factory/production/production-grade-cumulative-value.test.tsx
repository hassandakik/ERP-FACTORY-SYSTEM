import { screen, waitFor, within } from "@testing-library/react";
import { REPORT, openOverview } from "./productionOverviewFixtures";

describe("Production grade cumulative value", () => {
  it("keeps all three chart cards in one shared grid with aligned legend fields", async () => {
    openOverview();
    const season = await screen.findByTestId("card-category-pie");
    const grade = screen.getByTestId("card-grade-pie");
    const excluding = screen.getByTestId("card-grade-pie-no-wipers");
    expect(season.parentElement).toHaveClass("production-premium-chart-grid");
    expect(grade.parentElement).toBe(season.parentElement);
    expect(excluding.parentElement).toBe(season.parentElement);

    for (const card of [season, grade, excluding]) {
      const rows = within(card).getAllByRole("listitem");
      for (const row of rows) {
        expect(row).toHaveClass("production-premium-legend-row");
        expect(row.querySelector(".production-premium-legend-name")).not.toBeEmptyDOMElement();
        expect(row.querySelector(".production-premium-legend-percentage")).toHaveTextContent(/%$/);
        expect(row.querySelector(".production-premium-legend-weight")).toHaveTextContent(/kg$/);
      }
    }
  });

  it("uses bale-only weight and value, the overall cumulative rate, and the active valuation", async () => {
    const page = openOverview({
      report: (query) => {
        const selling = query.get("valuationMode") === "selling";
        return {
          ...REPORT,
          valuationMode: selling ? "selling" : "cost",
          production: { ...REPORT.production, totalValue: selling ? 6000 : 3900 },
          // Neither the filtered period rate nor the running estimate is used.
          filteredBalanceOnTable: { ...REPORT.filteredBalanceOnTable, costPerKg: 1.5 },
          runningTableBalance: { weightKg: 400, costPerKg: 2, value: 800 },
        };
      },
    });
    const chart = await screen.findByTestId("card-grade-pie-no-wipers");
    expect(within(chart).getByTestId("text-grade-cumulative-value")).toHaveTextContent("$1,875");
    const viewport = within(chart).getByRole("region", {
      name: "Production by Grade (excl. Wipers & Garbage) pie chart",
    });
    // The amount sits directly in the donut viewport, with no separate metric card or visible heading.
    expect(within(viewport).getByTestId("production-grade-cumulative-value")).toHaveTextContent(/^\$1,875$/);
    expect(within(chart).getByTestId("production-grade-cumulative-value")).toHaveAccessibleName(
      /Cost Value.*\$3,900.*2,700 kg.*\$0\.750\/kg.*\$1,875/,
    );
    expect(within(screen.getByTestId("card-grade-pie")).queryByTestId("text-grade-cumulative-value")).toBeNull();
    await page.user.click(screen.getByTestId("button-valuation-selling"));
    await waitFor(() => expect(screen.getByTestId("text-grade-cumulative-value")).toHaveTextContent("$3,975"));
    expect(screen.getByTestId("production-grade-cumulative-value")).toHaveAccessibleName(/Selling Value/);
  });

  it("preserves fractional cumulative-rate precision and negative results", async () => {
    openOverview({
      report: {
        ...REPORT,
        production: { ...REPORT.production, totalValue: 1000 },
        balanceOnTable: { ...REPORT.balanceOnTable, costPerKg: 0.7501234567 },
      },
    });
    expect(await screen.findByTestId("text-grade-cumulative-value")).toHaveTextContent("$-1,025.33");
    expect(screen.getByTestId("production-grade-cumulative-value")).toHaveAccessibleName(/0\.7501234567\/kg/);
  });

  it("does not show the calculation to cost-restricted roles", async () => {
    openOverview({ report: { ...REPORT, costsHidden: true } });
    await screen.findByTestId("card-grade-pie-no-wipers");
    expect(screen.queryByTestId("production-grade-cumulative-value")).toBeNull();
  });

  it("preserves the existing Owner profit visibility restriction", async () => {
    openOverview({ role: "Owner", user: { currentRole: "Owner" } });
    await screen.findByTestId("text-production-value");
    expect(screen.queryByTestId("production-grade-cumulative-value")).toBeNull();
  });
});
