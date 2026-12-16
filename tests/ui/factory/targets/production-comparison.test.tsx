/**
 * Production Comparison (/factory/production-comparison): two periods of the
 * production-value report side by side — bale and kilogram totals with their
 * differences and percentages, production profit, mix batches, and the
 * per-product matrix; plus loading, error and empty states.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond } from "../../pageHarness";
import { A_FROM, A_TO, B_FROM, B_TO, REPORT_URL, emptyReport } from "./productionComparisonFixtures";
import {
  cellsOf,
  chooseNovemberVsOctober,
  mountComparison,
  productRow,
  reportQueries,
  statSub,
  statValue,
} from "./productionComparisonPage";

describe("Production Comparison", () => {
  it("asks for both custom periods with the production-comparison view", async () => {
    const page = mountComparison();
    await chooseNovemberVsOctober(page);
    const queries = reportQueries(page);
    expect(queries).toContain(`from=${A_FROM}&to=${A_TO}&view=production-comparison&valuationMode=selling`);
    expect(queries).toContain(`from=${B_FROM}&to=${B_TO}&view=production-comparison&valuationMode=selling`);
    expect(page.writes()).toEqual([]);
  });

  it("shows each period's totals and the bale, kilogram and profit differences", async () => {
    const page = mountComparison();
    await chooseNovemberVsOctober(page);

    const periodA = screen.getByRole("heading", { name: "Period A" }).closest("article") as HTMLElement;
    expect(within(periodA).getByText(`${A_FROM} → ${A_TO}`)).toBeInTheDocument();
    expect(within(periodA).getByText("15", { exact: false }).textContent).toBe("15 bales");
    expect(within(periodA).getByText("750.5 kg")).toBeInTheDocument();
    const periodB = screen.getByRole("heading", { name: "Period B" }).closest("article") as HTMLElement;
    expect(within(periodB).getByText("450 kg")).toBeInTheDocument();

    expect(statValue("Bale Difference")).toBe("+5");
    expect(statSub("Bale Difference")).toBe("Period A vs Period B · 50.0%");
    expect(statValue("Kilogram Difference")).toBe("+300.5 kg");
    expect(statSub("Kilogram Difference")).toBe("Period A vs Period B · 66.8%");
    expect(statValue("Period A — Production Profit")).toBe("+$1,250.00");
    expect(statValue("Period B — Production Profit")).toBe("+$1,000.00");
    expect(statValue("Profit Difference")).toBe("+$250.00");
    expect(statSub("Profit Difference")).toBe("Period A vs Period B · 25.0%");

    // Mix batches linked to the products shown: A uses batches 1, 2, 3; B uses batch 9.
    expect(screen.getByText(/3 batches \/ 760 kg/)).toBeInTheDocument();
    expect(screen.getByText(/1 batches \/ 420 kg/)).toBeInTheDocument();
  });

  it("lists every product with both periods, its grade, Arabic name and the differences", async () => {
    const page = mountComparison();
    await chooseNovemberVsOctober(page);

    expect(cellsOf(productRow("Cream Shirts"))).toEqual([
      "Cream Shirts",
      "قمصان كريم",
      "Shirts",
      "CREAM",
      "2 workers",
      "10",
      "8",
      "+2",
      "450.5",
      "400",
      "+50.5",
    ]);
    expect(cellsOf(productRow("Grade2 Jeans"))).toEqual([
      "Grade2 Jeans",
      "—",
      "Jeans",
      "#2",
      "1 worker",
      "5",
      "0",
      "+5",
      "300",
      "0",
      "+300",
    ]);
    // Only made in Period B: a fall in both bales and weight, no grade and no workers.
    expect(cellsOf(productRow("Loose Socks"))).toEqual([
      "Loose Socks",
      "—",
      "Socks",
      "—",
      "—",
      "0",
      "2",
      "-2",
      "0",
      "50",
      "-50",
    ]);
  });

  it("opens the bales-by-worker breakdown for a product", async () => {
    const page = mountComparison();
    await chooseNovemberVsOctober(page);
    await page.user.click(within(productRow("Cream Shirts")).getByRole("button", { name: /2 workers/ }));
    // Ali pressed 6 in A; Bea 4 in A and 8 in B — most bales first.
    const bea = defined((await screen.findByText("12 bales")).parentElement, "...findByText('12 bales')).parentElement")
      .parentElement as HTMLElement;
    expect(bea.textContent).toBe("Bea12 balesPeriod A: 4Period B: 8");
    const ali = defined(screen.getByText("6 bales").parentElement, "getByText('6 bales').parentElement")
      .parentElement as HTMLElement;
    expect(ali.textContent).toBe("Ali6 balesPeriod A: 6Period B: 0");
  });

  it("shows a falling period in red with a negative difference and no profit cards when costs are hidden", async () => {
    const page = mountComparison({
      a: { ...emptyReportWith(3, 90), costsHidden: true },
      b: { ...emptyReportWith(5, 120), costsHidden: true },
    });
    await chooseNovemberVsOctober(page, () => expect(statValue("Bale Difference")).toBe("-2"));
    expect(statSub("Bale Difference")).toBe("Period A vs Period B · -40.0%");
    expect(statValue("Kilogram Difference")).toBe("-30 kg");
    expect(screen.queryByText("Profit Difference")).not.toBeInTheDocument();
    expect(screen.queryByText("Raw Material by Supplier")).not.toBeInTheDocument();
  });

  it("shows the empty message when neither period produced anything", async () => {
    mountComparison({ a: emptyReport, b: emptyReport });
    expect(await screen.findByText("No production data found for either period.")).toBeInTheDocument();
    expect(statValue("Bale Difference")).toBe("0");
    expect(statSub("Bale Difference")).toBe("This Month vs Last Month");
    expect(screen.getAllByText("No product data")).toHaveLength(2);
  });

  it("shows the server's message when a period fails to load", async () => {
    mountComparison({
      api: (api) => api.get(REPORT_URL, respond(500, { message: "Report service unavailable" })),
    });
    expect(await screen.findByText("Failed to load production data")).toBeInTheDocument();
    expect(screen.getByText("Report service unavailable")).toBeInTheDocument();
    expect(screen.queryByTestId("table-production-comparison")).not.toBeInTheDocument();
  });

  it("switches presets: today against yesterday, and this year against last year", async () => {
    const page = mountComparison({ embedded: true });
    expect(screen.queryByRole("heading", { name: "Production Comparison" })).not.toBeInTheDocument();
    const presets = screen.getByRole("group", { name: "Comparison period" });
    await page.user.click(within(presets).getByRole("button", { name: "This Year vs Last Year" }));
    const year = new Date().getFullYear();
    await waitFor(() =>
      expect(reportQueries(page)).toContain(
        `from=${year - 1}-01-01&to=${year - 1}-12-31&view=production-comparison&valuationMode=selling`
      )
    );
    expect(await screen.findByRole("heading", { name: "Last Year" })).toBeInTheDocument();
    await page.user.click(within(presets).getByRole("button", { name: "Today vs Yesterday" }));
    expect(await screen.findByRole("heading", { name: "Yesterday" })).toBeInTheDocument();
    expect(within(presets).getByRole("button", { name: "Today vs Yesterday" })).toHaveAttribute("aria-pressed", "true");
  });
});

function emptyReportWith(qty: number, kg: number) {
  return {
    production: {
      totalBales: qty,
      totalWeightKg: kg,
      byProduct: [
        { articleCode: "HMD1101", productName: "Number One", categoryName: "Shirts", qty, totalWeightKg: kg },
      ],
    },
    summary: { batchCost: 1, productionValue: 2, statusValue: 3 },
  };
}
