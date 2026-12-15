/**
 * Stock & Sales Report: period rows filter on the period and quantity columns
 * while the Total row keeps the report summary. In the detail view a section
 * gets rules only when the entire same-company snapshot is verified, and money columns
 * never get a picker.
 */
import { defined } from "@shared/defined";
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

function open(route: string, api: NonNullable<Parameters<typeof renderPage>[1]>["api"]) {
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
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

  expect(screen.getByTestId("stock-in-sales-periods-filtered")).toHaveTextContent(/1.*2/);
  const total = screen.getByText("Total").closest("tr");
  expect(total).toHaveTextContent("12");
});

const detailRoute = "/stock-in-sales-report?view=detail&startDate=2026-11-01&endDate=2026-11-30";
const detailMetadata = {
  generatedAt: "2026-12-10T00:00:00Z",
  period: { startDate: "2026-11-01", endDate: "2026-11-30" },
  summary: metrics(0, 70),
  counts: { stockIn: 0, stockOut: 2, adjustments: 0 },
};
const sale = (id: number, activityDate: string, stockItemName: string, quantity: number) => ({
  section: "stockOut",
  row: {
    id,
    sourceType: "Sale",
    isCreditSale: false,
    activityDate,
    stockItemId: id,
    stockItemName,
    locationName: "Main",
    quantity,
    totalSales: quantity * 10,
    totalCost: quantity * 9,
    costProfit: quantity,
    avgProfitPerBale: 1,
  },
});
const completeDetail = {
  companyId: 1,
  snapshotToken: "stock-flow-ui-test",
  offset: 0,
  total: 2,
  items: [sale(1, "2026-11-02", "Shirt", 3), sale(2, "2026-11-03", "Jeans", 4)],
  nextOffset: null,
  metadata: detailMetadata,
};

it("filters complete detail rows without offering money-column pickers", async () => {
  const page = open(detailRoute, (api) => api.get("/api/reports/stock-in-sales/detail", completeDetail));
  await page.user.click(await screen.findByTestId("stock-out-detail-desktop-date"));
  expect(screen.queryByTestId("stock-out-detail-desktop-value")).toBeNull();

  const filter = await screen.findByRole("dialog", { name: "Date column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "2026-11-03" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

  expect(screen.getByText("Jeans")).toBeInTheDocument();
  expect(screen.queryByText("Shirt")).toBeNull();
});

it.each([
  ["incomplete snapshot", { ...completeDetail, total: 3 }],
  ["wrong company", { ...completeDetail, companyId: 2 }],
  [
    "legacy truncated response",
    {
      generatedAt: detailMetadata.generatedAt,
      period: detailMetadata.period,
      summary: detailMetadata.summary,
      stockIn: { rows: [], total: 3, page: 1, limit: 1, totalPages: 3, truncated: true },
      stockOut: {
        rows: completeDetail.items.map((item) => item.row),
        total: 2,
        page: 1,
        limit: 2,
        totalPages: 1,
        truncated: false,
      },
    },
  ],
])("rejects %s instead of publishing partial details or column filters", async (_description, response) => {
  open(detailRoute, (api) => api.get("/api/reports/stock-in-sales/detail", response));
  expect(await screen.findByText("Unable to load details")).toBeInTheDocument();
  expect(screen.queryByTestId("stock-in-detail-filters")).toBeNull();
  expect(screen.queryByTestId("stock-out-detail-desktop-date")).toBeNull();
  expect(screen.queryByText("Shirt")).toBeNull();
  expect(screen.queryByText("Jeans")).toBeNull();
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
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

  expect(screen.getAllByText("Jeans").length).toBeGreaterThan(0);
  expect(screen.queryByText("Shirt")).toBeNull();
});

const comparisonRoute = "/stock-in-sales-report?view=comparison&grouping=monthly&sideALocationId=1&sideBLocationId=2";
function comparisonFixture(rowCount = 2) {
  const side = {
    stockInQty: 3,
    stockInValue: 30,
    stockInAvgRate: 10,
    stockOutQty: 1,
    totalSales: 20,
    costOfSales: 10,
    costProfit: 10,
    avgProfitPerBale: 10,
  };
  const set = { sideA: side, sideB: side, difference: side };
  return {
    generatedAt: "2026-12-10T00:00:00Z",
    summary: set,
    rows: ["2026-01", "2026-02"].map((periodKey) => ({
      ...set,
      periodKey,
      periodStart: periodKey + "-01",
      periodEnd: periodKey + "-28",
    })),
    rowCount,
    itemRows: [],
    itemRowCount: 0,
  };
}

it("filters the overall and period comparison independently without exposing monetary facets or losing period labels", async () => {
  const page = open(comparisonRoute, (api) => api.get("/api/reports/stock-in-sales/comparison", comparisonFixture()));
  const overall = defined(
    (await screen.findByRole("heading", { name: "Overall comparison" })).closest("section"),
    "...ll comparison' })).closest('section')"
  );
  const periods = defined(
    (await screen.findByRole("heading", { name: "Period comparison" })).closest("section"),
    "...od comparison' })).closest('section')"
  );
  await page.user.click(await within(overall).findByTestId("stock-comparison-overall-desktop-metric"));
  let filter = await screen.findByRole("dialog", { name: "Metric column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "Stock Out Qty" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
  expect(within(overall).getByTestId("stock-comparison-overall-filtered")).toHaveTextContent(/1.*8/);
  expect(within(periods).getAllByRole("row")).toHaveLength(17);

  await page.user.click(within(periods).getByTestId("stock-comparison-period-desktop-metric"));
  filter = await screen.findByRole("dialog", { name: "Metric column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "Stock Out Qty" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
  expect(within(periods).getByTestId("stock-comparison-period-filtered")).toHaveTextContent(/2.*16/);
  expect(within(periods).getAllByRole("row")).toHaveLength(3);
  expect(within(periods).getByText("January 2026")).toBeInTheDocument();
  expect(within(periods).getByText("February 2026")).toBeInTheDocument();
  expect(within(periods).queryByTestId("stock-comparison-period-desktop-a")).toBeNull();

  await page.user.click(within(periods).getByTestId("stock-comparison-period-desktop-period"));
  filter = await screen.findByRole("dialog", { name: "Period column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "2026-02" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
  expect(within(periods).getAllByRole("row")).toHaveLength(2);
  expect(within(periods).queryByText("January 2026")).toBeNull();
});

it("does not offer period facets when the reported period count is incomplete", async () => {
  open(comparisonRoute, (api) => api.get("/api/reports/stock-in-sales/comparison", comparisonFixture(3)));
  await screen.findByText("3 periods");
  expect(screen.queryByTestId("stock-comparison-period-filters")).toBeNull();
  expect(screen.getByText("Period filters require the complete comparison.")).toBeInTheDocument();
});
