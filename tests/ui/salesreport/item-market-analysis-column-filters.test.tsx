/**
 * Item Market Analysis: Status and quantity rules hide company-item rows after
 * the toolbar and before the 250-row window. Purchase, revenue, profit and
 * margin columns have no picker.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import ItemMarketAnalysis from "@/pages/item-market-analysis/ItemMarketAnalysis";

const row = (stockItemId: number, name: string, marketStatus: string, soldQty: number) => ({
  companyId: 1,
  companyCode: "TC",
  companyName: "Test Co",
  stockItemId,
  code: `SI-${stockItemId}`,
  name,
  stockGroupId: null,
  stockGroupName: "Tops",
  importCount: 1,
  importedQty: 10,
  purchaseValue: 100,
  weightedPurchaseCost: 10,
  purchaseValueWithOffloading: 110,
  weightedPurchaseCostWithOffloading: 11,
  purchaseCurrencies: ["USD"],
  soldQty,
  revenue: soldQty * 15,
  historicalCost: soldQty * 10,
  profit: soldQty * 5,
  avgSellingPrice: 15,
  profitPerUnit: 5,
  marginPct: 33,
  marketStatus,
});

it("filters market rows by status without exposing money pickers", async () => {
  const route = "/item-market-analysis";
  window.history.replaceState(null, "", route);
  const page = renderPage(<ItemMarketAnalysis />, {
    route,
    role: "Admin",
    api: (api) =>
      api.get("/api/reports/item-market-analysis", {
        salesReportTotals: { soldQty: 0, revenue: 0, profit: 0 },
        generatedAt: "2026-12-10T00:00:00Z",
        rows: [row(1, "Shirt", "strong", 6), row(2, "Jeans", "no_sales", 0)],
        stockGroups: ["Tops"],
        companySummaries: [],
        summary: { itemCount: 2, importedQty: 20, soldQty: 6, revenue: 90, profit: 30, marginPct: 33 },
      }),
  });
  await screen.findByTestId("row-item-market-1-2");
  expect(screen.queryByTestId("item-market-desktop-revenue")).toBeNull();
  expect(screen.queryByTestId("item-market-desktop-profit")).toBeNull();

  await page.user.click(screen.getByTestId("item-market-desktop-status"));
  const filter = await screen.findByRole("dialog", { name: "Status column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "Strong" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

  expect(screen.getByTestId("row-item-market-1-1")).toBeInTheDocument();
  expect(screen.queryByTestId("row-item-market-1-2")).toBeNull();
  expect(screen.getByTestId("item-market-filtered")).toHaveTextContent(/1.*2/);
});
