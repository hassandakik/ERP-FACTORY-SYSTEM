/**
 * Stock & Sales Report: period rows filter on the period and quantity columns
 * while the Total row keeps the report summary. In the detail view a section
 * gets rules only when the server sent all of its lines, and money columns
 * never get a picker.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import StockInSalesReport from "@/pages/stock-in-sales-report/StockInSalesReport";

const metrics = (stockInQty: number, totalSales: number) => ({
  openingStockQty: 10,
  openingStockValue: 100,
  stockInQty,
  stockInValue: stockInQty * 10,
  stockInAvgRate: 10,
  stockAdjustmentQty: 0,
  stockAdjustmentValue: 0,
  totalAvailableQty: 10 + stockInQty,
  stockOutQty: 2,
  stockOutValue: 20,
  closingStockQty: 8 + stockInQty,
  closingStockValue: (8 + stockInQty) * 10,
  totalSales,
  costOfSales: 20,
  costProfit: totalSales - 20,
  avgProfitPerBale: 0,
});
const period = (periodKey: string, stockInQty: number) => ({
  ...metrics(stockInQty, 50),
  periodKey,
  periodStart: `${periodKey}-01`,
  periodEnd: `${periodKey}-28`,
});

function open(route: string, api: Parameters<typeof renderPage>[1]["api"]) {
  window.history.replaceState(null, "", route);
  return renderPage(<StockInSalesReport />, { route, role: "Admin", api });
}

it("hides period rows by Stock In while the Total row keeps the summary", async () => {
  const page = open("/stock-in-sales-report", (api) =>
    api.get("/api/reports/stock-in-sales", {
      generatedAt: "2026-12-10T00:00:00Z",
      summary: metrics(12, 100),
      rows: [period("2026-01", 5), period("2026-02", 7)],
      rowCount: 2,
    })
  );
  await screen.findByTestId("stock-in-sales-periods-desktop-stockIn");
  expect(screen.queryByTestId("stock-in-sales-periods-desktop-sales")).toBeNull();

  await page.user.click(screen.getByTestId("stock-in-sales-periods-desktop-stockIn"));
  const filter = await screen.findByRole("dialog", { name: "Stock In column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "7" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

  expect(screen.getByTestId("stock-in-sales-periods-filtered")).toHaveTextContent(/1.*2/);
  const total = screen.getByText("Total").closest("tr");
  expect(total).toHaveTextContent("12");
});

it("filters complete detail sections and gives a truncated section no rules", async () => {
  const sale = (id: number, activityDate: string, stockItemName: string, quantity: number) => ({
    id,
    activityDate,
    stockItemId: id,
    stockItemName,
    locationName: "Main",
    quantity,
    totalSales: quantity * 10,
    costProfit: quantity,
  });
  const paged = <T,>(rows: T[], truncated = false) => ({
    rows,
    total: rows.length,
    page: 1,
    limit: rows.length,
    totalPages: 1,
    truncated,
  });
  const page = open("/stock-in-sales-report?view=detail&startDate=2026-11-01&endDate=2026-11-30", (api) =>
    api.get("/api/reports/stock-in-sales/detail", {
      generatedAt: "2026-12-10T00:00:00Z",
      period: { startDate: "2026-11-01", endDate: "2026-11-30" },
      summary: metrics(0, 70),
      stockIn: paged([], true),
      stockOut: paged([sale(1, "2026-11-02", "Shirt", 3), sale(2, "2026-11-03", "Jeans", 4)]),
    })
  );
  await page.user.click(await screen.findByTestId("stock-out-detail-desktop-date"));
  expect(screen.queryByTestId("stock-in-detail-filters")).toBeNull();
  expect(screen.queryByTestId("stock-out-detail-desktop-value")).toBeNull();

  const filter = await screen.findByRole("dialog", { name: "Date column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "2026-11-03" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

  expect(screen.getByText("Jeans")).toBeInTheDocument();
  expect(screen.queryByText("Shirt")).toBeNull();
});

it("filters every comparison item row by group before the item pages", async () => {
  const set = (qty: number) => {
    const side = {
      stockInQty: qty,
      stockInValue: qty * 10,
      stockInAvgRate: 10,
      stockOutQty: 1,
      totalSales: 20,
      costOfSales: 10,
      costProfit: 10,
      avgProfitPerBale: 10,
    };
    return { sideA: side, sideB: side, difference: { ...side, stockInQty: 0 } };
  };
  const item = (stockItemId: number, stockItemName: string, stockGroupName: string) => ({
    ...set(stockItemId),
    stockItemId,
    stockItemCode: `SI-${stockItemId}`,
    stockItemName,
    stockGroupId: null,
    stockGroupName,
  });
  const page = open("/stock-in-sales-report?view=comparison&sideALocationId=1&sideBLocationId=2", (api) =>
    api
      .get("/api/locations", [
        { id: 1, name: "Main" },
        { id: 2, name: "Branch" },
      ])
      .get("/api/reports/stock-in-sales/comparison", {
        generatedAt: "2026-12-10T00:00:00Z",
        summary: set(3),
        rows: [],
        rowCount: 0,
        itemRows: [item(1, "Shirt", "Tops"), item(2, "Jeans", "Bottoms")],
        itemRowCount: 2,
      })
  );
  await page.user.click(await screen.findByTestId("stock-in-sales-comparison-items-desktop-group"));
  const filter = await screen.findByRole("dialog", { name: "Stock Group column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "Bottoms" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

  expect(screen.getAllByText("Jeans").length).toBeGreaterThan(0);
  expect(screen.queryByText("Shirt")).toBeNull();
});
