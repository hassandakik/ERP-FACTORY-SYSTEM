/**
 * How the production figures explain themselves: the calculation under each
 * figure for cost and selling prices, and the pop-up that shows it (a mouse
 * only previews, a click or tap keeps it open until it is clicked again).
 */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  getProductionSummaryFormulas,
  ProductionSummaryFormulaScope,
  ProductionSummaryMetric,
} from "@/pages/factory/dailyproductionreport/components/ProductionSummaryMetric";
import { renderPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { REPORT } from "./productionOverviewFixtures";

const FORMULAS = getProductionSummaryFormulas(REPORT, "selling", 1649.5, 39.27);

function openMetrics() {
  return renderPage(
    <ProductionSummaryFormulaScope>
      <ProductionSummaryMetric formula={FORMULAS.profit} testId="profit" className="">
        1649.5
      </ProductionSummaryMetric>
      <ProductionSummaryMetric formula={FORMULAS.margin} testId="margin" className="">
        39.3%
      </ProductionSummaryMetric>
    </ProductionSummaryFormulaScope>,
    { appMode: "factory", axe: FACTORY_AXE }
  );
}

const shown = (id: string) => screen.queryByTestId(`${id}-formula`);

describe("Production figure calculations", () => {
  it("names the price used, and does not multiply bales sold at different prices", () => {
    const report = {
      ...REPORT,
      production: {
        ...REPORT.production,
        byProduct: [{ ...REPORT.production.byProduct[0], qty: 20, pricePerBale: 120, totalValue: 2350 }],
      },
    };
    const { value, profit } = getProductionSummaryFormulas(report, "cost", 549.5, 17.7);
    expect(value.label).toBe("Cost Value");
    expect(value.formula).toBe("Sum of catalogue production cost price per regular bale (not per kg)");
    expect(value.details[1]).toMatch(/^SUM-A — Summer Mix A: 20 bales, sum of individual prices = \$2,350(\.00)?$/);
    expect(profit.formula).toBe("Cost Value − Weight Cost");

    const selling = getProductionSummaryFormulas(REPORT, "selling", 1649.5, 39.27).value;
    expect(selling.label).toBe("Selling Value");
    expect(selling.details[1]).toMatch(/^SUM-A — Summer Mix A: 20 × \$120(\.00)? = \$2,400(\.00)?$/);
  });

  it("explains a report that has no figures yet", () => {
    const formulas = getProductionSummaryFormulas(undefined, "selling", 0, 0);
    expect(formulas.weightCost.details).toContain("Cumulative rate: Unavailable");
    expect(formulas.margin.details).toEqual(["When selling value is zero or negative, the report returns 0%."]);
    expect(formulas.margin.result).toBe("0.0%");
    expect(formulas.batches.details).toEqual(["Original batches: 0"]);
  });

  it("previews under the mouse, stays while the mouse is on it, and closes after it leaves", async () => {
    const page = openMetrics();
    const profit = screen.getByTestId("profit");
    await page.user.hover(profit);
    const popup = await screen.findByTestId("profit-formula");
    await page.user.unhover(profit);
    await page.user.hover(popup);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(shown("profit")).toBeInTheDocument();
    await page.user.unhover(popup);
    await waitFor(() => expect(shown("profit")).not.toBeInTheDocument());
  });

  it("keeps a clicked calculation while another figure is passed over, until it is clicked again", async () => {
    const page = openMetrics();
    const profit = screen.getByTestId("profit");
    await page.user.click(profit);
    expect(await screen.findByTestId("profit-formula")).toHaveTextContent("Profit calculation");
    await page.user.hover(screen.getByTestId("margin"));
    expect(shown("profit")).toBeInTheDocument();
    expect(shown("margin")).not.toBeInTheDocument();
    await page.user.click(profit);
    await waitFor(() => expect(shown("profit")).not.toBeInTheDocument());
  });

  it("opens on a tap and stays open when the finger lifts", async () => {
    const page = openMetrics();
    await page.user.pointer({ keys: "[TouchA]", target: screen.getByTestId("margin") });
    expect(await screen.findByTestId("margin-formula")).toHaveTextContent("Result: 39.3%");
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(shown("margin")).toBeInTheDocument();
  });
});
