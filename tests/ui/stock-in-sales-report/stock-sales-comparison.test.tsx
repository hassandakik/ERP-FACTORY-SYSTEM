/** Stock & Sales Comparison: choosing both sides, swapping them, the item metric, pages and the workbook. */
import { afterEach, beforeEach, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { createComparisonMetricFormatter } from "@/pages/stock-in-sales-report/createComparisonMetricFormatter";
import { captureDownloads } from "../downloads";
import { choose } from "../pageControls";
import { respond } from "../pageHarness";
import { sheetText } from "../workbookSheet";
import { openReport, REPORT } from "./stockInSalesPage";

const COMPARE = `${REPORT}/comparison`;
const side = (qty: number, profit: number) => ({
  stockInQty: qty,
  stockInValue: qty * 10,
  stockInAvgRate: 10,
  stockOutQty: 1,
  totalSales: 20,
  costOfSales: 10,
  costProfit: profit,
  avgProfitPerBale: profit,
});
const set = (a: number, b: number) => ({ sideA: side(a, a), sideB: side(b, b), difference: side(a - b, a - b) });
const item = (stockItemId: number, a: number, b: number) => ({
  ...set(a, b),
  stockItemId,
  stockItemCode: `SI-${stockItemId}`,
  stockItemName: `Item ${stockItemId}`,
  stockGroupId: 7,
  stockGroupName: "Tops",
});
const comparison = (items: ReturnType<typeof item>[], periodKey = "2026-03") => ({
  summary: set(9, 4),
  rows: [{ ...set(9, 4), periodKey }],
  rowCount: 1,
  itemRows: items,
  itemRowCount: items.length,
});

let files: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  files = captureDownloads();
});
afterEach(() => files.restore());

it("writes rates in the currency being viewed, negative ones with their sign", () => {
  const inUsd = createComparisonMetricFormatter((n) => `$${n}`, { currencyCode: "USD", amount: Number });
  expect(inUsd("costProfit", "money", -5)).toBe("-$5");
  expect(inUsd("avgProfitPerBale", "rate", -1.234567)).toBe("-$ 1.23");
  expect(inUsd("stockInAvgRate", "rate", 1.234567)).toBe("$ 1.234567");
  const inCfa = createComparisonMetricFormatter((n) => `CFA ${n}`, {
    currencyCode: "CFA",
    amount: (n) => Number(n) * 600,
  });
  expect(inCfa("stockInAvgRate", "rate", -2)).toBe("-CFA 1,200");
  const inZmw = createComparisonMetricFormatter((n) => `K ${n}`, {
    currencyCode: "ZMW",
    amount: (n) => Number(n) * 20,
  });
  expect(inZmw("stockInAvgRate", "rate", 2)).toMatch(/40/);
});

it("compares two locations, swaps them with their groups, and clears", async () => {
  const page = openReport("?view=comparison&grouping=monthly&startDate=2026-01-01&endDate=2026-06-30&search=it", {
    api: (api) => api.get(COMPARE, comparison([item(1, 9, 4)])),
  });
  expect(screen.getByText("Choose both comparison locations")).toBeInTheDocument();
  await choose(page, "select-comparison-location-a", "Main");
  await choose(page, "select-comparison-location-b", "Branch");
  await page.user.click(screen.getByTestId("button-comparison-groups-a"));
  await page.user.click(screen.getByRole("checkbox", { name: "Tops" }));
  await page.user.click(screen.getByRole("checkbox", { name: "Shoes" }));
  await page.user.click(screen.getByRole("checkbox", { name: "Tops" }));
  await page.user.keyboard("{Escape}");
  expect(screen.getByTestId("button-comparison-groups-a")).toHaveTextContent("1 group");
  expect((await screen.findAllByText("March 2026")).length).toBeGreaterThan(0);
  const last = () => page.api.callsTo("GET", COMPARE).at(-1)?.query;
  await waitFor(() => expect(last()?.get("sideAStockGroupIds")).toBe("8"));
  expect(last()?.get("startDate")).toBe("2026-01-01");
  expect(last()?.get("search")).toBe("it");
  await page.user.click(screen.getByTitle("Swap sides"));
  await waitFor(() => expect(last()?.get("sideBStockGroupIds")).toBe("8"));
  expect(last()?.get("sideALocationId")).toBe("2");
  expect(last()?.get("sideAStockGroupIds")).toBeNull();
  await page.user.click(screen.getByRole("button", { name: "Clear" }));
  expect(await screen.findByText("Choose both comparison locations")).toBeInTheDocument();
});

const ready = "?view=comparison&grouping=yearly&sideALocationId=1&sideBLocationId=2";

it("shows the chosen metric for every item, fifty at a time", async () => {
  const many = Array.from({ length: 51 }, (_, index) => item(index + 1, 9, 4));
  const page = openReport(ready, { api: (api) => api.get(COMPARE, comparison(many, "2026")) });
  const row = (await screen.findByText("Item 1")).closest("tr");
  expect(row).toHaveTextContent("+");
  await choose(page, "select-item-comparison-metric", "Stock In Qty");
  expect(screen.getByText("Item 1").closest("tr")).toHaveTextContent(/Item 1SI-1Tops94\+5/);
  expect(screen.queryByText("Item 51")).toBeNull();
  await page.user.click(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByText("Item 51")).toBeInTheDocument();
  await choose(page, "select-stock-in-sales-comparison-grouping", "Daily");
  await waitFor(() => expect(page.api.callsTo("GET", COMPARE).at(-1)?.query.get("grouping")).toBe("daily"));
});

it("exports the totals, the periods and every item", async () => {
  const page = openReport(ready, { api: (api) => api.get(COMPARE, comparison([item(1, 4, 9)], "2026")) });
  await screen.findByText("Item 1");
  await page.user.click(screen.getByTestId("button-export-stock-sales-comparison"));
  await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
  await waitFor(() => expect(files.files).toHaveLength(1), { timeout: 15_000 });
  const text = async (sheet: string) => (await sheetText(files.files[0].blob, sheet)).join("\n");
  expect(await text("Overall comparison")).toMatch(/Metric \| Unit \| Main \| Branch \| Difference/);
  expect(await text("Overall comparison")).toMatch(/Stock In Qty \| Qty \| 9 \| 4 \| 5/);
  expect(await text("Period comparison")).toMatch(/2026 \| Cost Profit \| USD \| 9 \| 4 \| 5/);
  expect(await text("Items - Cost Profit")).toMatch(/Item 1 \| SI-1 \| Tops \| USD \| 4 \| 9 \| -5/);
}, 30_000);

it("shows why the comparison failed, and tries again", async () => {
  const page = openReport(ready, { api: (api) => api.get(COMPARE, respond(400, { message: "Too many groups" })) });
  expect(await screen.findByText("Unable to load the comparison", {}, { timeout: 8000 })).toBeInTheDocument();
  page.api.get(COMPARE, comparison([]));
  await page.user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No matching stock items found.")).toBeInTheDocument();
  expect(within(document.body).queryByText("Unable to load the comparison")).toBeNull();
});
