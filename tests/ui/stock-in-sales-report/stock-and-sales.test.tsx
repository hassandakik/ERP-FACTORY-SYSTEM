/** Stock & Sales Report: the period overview and the details behind one period. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { resolveGrouping } from "@/pages/stock-in-sales-report/StockInSalesReportSummaryModel";
import { captureDownloads } from "../downloads";
import { respond } from "../pageHarness";
import { sheetText } from "../workbookSheet";
import { metrics, openReport, REPORT } from "./stockInSalesPage";

const period = (periodKey: string, stockInQty: number, profit: number) => ({
  ...metrics(stockInQty, 50, profit),
  periodKey,
  periodStart: `${periodKey}-01`,
  periodEnd: `${periodKey}-28`,
});
const overview = {
  generatedAt: "2026-12-10T00:00:00Z",
  summary: metrics(12, 100, -40),
  rows: [period("2026-01", 5, 30), period("2026-02", 7, -70)],
  rowCount: 2,
};

let files: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  files = captureDownloads();
});
afterEach(() => files.restore());

const exportAs = async (page: ReturnType<typeof openReport>, name: string) => {
  await page.user.click(screen.getByRole("button", { name: /Export/ }));
  await page.user.click(await screen.findByRole("menuitem", { name }));
};

describe("the overview", () => {
  it("asks for the chosen locations, groups and text, and opens a period with them", async () => {
    const page = openReport("", { api: (api) => api.get(REPORT, overview) });
    expect(await screen.findByText("February 2026")).toBeInTheDocument();
    expect(screen.getByTestId("text-stock-in-sales-profit")).toHaveTextContent("-");
    await page.user.click(screen.getByTestId("button-stock-in-sales-location-filter"));
    await page.user.click(screen.getByRole("checkbox", { name: "Main" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Branch" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Main" }));
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("button-stock-in-sales-group-filter"));
    await page.user.click(screen.getByRole("checkbox", { name: "Shoes" }));
    await page.user.keyboard("{Escape}");
    await page.user.type(screen.getByPlaceholderText("Search items..."), "shirt");
    await waitFor(() => {
      const query = page.api.callsTo("GET", REPORT).at(-1)?.query;
      expect(query?.get("locationIds")).toBe("2");
      expect(query?.get("stockGroupIds")).toBe("8");
      expect(query?.get("search")).toBe("shirt");
      expect(query?.get("grouping")).toBe("monthly");
    });
    await page.user.click(await screen.findByText("January 2026"));
    const target = new URLSearchParams(page.path().split("?")[1]);
    expect(Object.fromEntries(target)).toEqual({
      view: "detail",
      startDate: "2026-01-01",
      endDate: "2026-01-28",
      periodLabel: "January 2026",
      locationIds: "2",
      stockGroupIds: "8",
      search: "shirt",
    });
  });

  it("takes the choices along to the comparison, and clears them", async () => {
    const page = openReport("", { api: (api) => api.get(REPORT, overview) });
    await screen.findByText("January 2026");
    await page.user.click(screen.getByTestId("button-stock-in-sales-location-filter"));
    await page.user.click(screen.getByRole("checkbox", { name: "Main" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Branch" }));
    await page.user.click(screen.getByRole("checkbox", { name: "All Locations" }));
    expect(screen.getByTestId("button-stock-in-sales-location-filter")).toHaveTextContent("All Locations");
    await page.user.click(screen.getByRole("checkbox", { name: "Main" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Branch" }));
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("button-stock-in-sales-compare"));
    const target = new URLSearchParams(page.path().split("?")[1]);
    expect(target.get("view")).toBe("comparison");
    expect([target.get("sideALocationId"), target.get("sideBLocationId")]).toEqual(["1", "2"]);
  });

  it("clears every filter", async () => {
    const page = openReport("", { api: (api) => api.get(REPORT, overview) });
    await screen.findByText("January 2026");
    await page.user.click(screen.getByTestId("button-stock-in-sales-group-filter"));
    await page.user.click(screen.getByRole("checkbox", { name: "Tops" }));
    await page.user.keyboard("{Escape}");
    expect(screen.getByTestId("button-stock-in-sales-group-filter")).toHaveTextContent("1 Group");
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByTestId("button-stock-in-sales-group-filter")).toHaveTextContent("All Groups");
  });

  it("says there was no activity, or why it did not load", async () => {
    const page = openReport("", { api: (api) => api.get(REPORT, respond(500, { message: "Report is busy" })) });
    expect(await screen.findByText("Report is busy", {}, { timeout: 8000 })).toBeInTheDocument();
    page.api.get(REPORT, { ...overview, rows: [], rowCount: 0 });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No stock or sales activity found for these filters.")).toBeInTheDocument();
  });

  it("exports the periods to Excel and CSV", async () => {
    const page = openReport("", { api: (api) => api.get(REPORT, overview) });
    await screen.findByText("January 2026");
    await exportAs(page, "Export Excel");
    await waitFor(() => expect(files.files).toHaveLength(1), { timeout: 15_000 });
    const sheet = await sheetText(files.files[0].blob, "Stock & Sales Report");
    expect(sheet.find((row) => row.startsWith("February 2026"))).toMatch(
      /^February 2026 \| 10 \| 7 \| 2 \| 15 \| 150 \|/
    );
    await exportAs(page, "Export CSV");
    await waitFor(() => expect(files.files).toHaveLength(2));
    expect(await files.files[1].blob.text()).toMatch(/January 2026"?,"?10"?,"?5"?,"?2"?,"?13"?,"?130"?,"?50"?,"?30/);
    page.api.get("/api/excel-export/appearance", respond(403, { message: "Denied" }));
    await exportAs(page, "Export Excel");
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    await exportAs(page, "Print");
    expect(print).toHaveBeenCalledOnce();
    print.mockRestore();
  }, 30_000);

  it.each([
    ["today", "", "", "daily"],
    ["last_6_months", "", "", "monthly"],
    ["all_time", "", "", "yearly"],
    ["custom", "2026-01-01", "2026-02-14", "daily"],
    ["custom", "2026-01-01", "2026-02-15", "monthly"],
    ["custom", "2020-01-01", "2026-01-01", "yearly"],
    ["custom", "2026-01-01", "", "monthly"],
  ] as const)("groups %s %s–%s by %s", (preset, fromDate, toDate, grouping) => {
    expect(resolveGrouping({ preset, fromDate, toDate })).toBe(grouping);
  });
});

describe("the details of a period", () => {
  const query = "?view=detail&startDate=2026-11-01&endDate=2026-11-30&periodLabel=November&locationIds=1&search=s";
  const stockIn = (id: number, containerNumber: string, locationName: string, quantity: number) => ({
    section: "stockIn",
    row: {
      id,
      activityDate: `2026-11-0${id}`,
      containerNumber,
      stockItemId: 5,
      stockItemName: "Shirt",
      locationName,
      quantity,
      unitRate: 10,
      totalValue: quantity * 10,
    },
  });
  const sale = (id: number, locationName: string, quantity: number, over: Record<string, unknown> = {}) => ({
    section: "stockOut",
    row: {
      id,
      sourceType: "Sale",
      isCreditSale: false,
      activityDate: "2026-11-05",
      stockItemId: 5,
      stockItemName: "Shirt",
      locationName,
      quantity,
      totalSales: quantity * 20,
      totalCost: quantity * 10,
      costProfit: quantity * 10,
      ...over,
    },
  });
  const adjustment = (id: number, direction: "In" | "Out", quantity: number) => ({
    section: "adjustments",
    row: {
      id,
      activityDate: "2026-11-06",
      voucherNumber: `ADJ-${id}`,
      adjustmentType: "Count",
      direction,
      locationName: "Main",
      stockItemName: "Shirt",
      quantity,
      unitRate: 10,
      totalValue: quantity * 10,
    },
  });
  const items = [
    stockIn(1, "MSKU1", "Main", 6),
    stockIn(2, "MSKU2", "Branch", 4),
    sale(1, "Main", 3),
    sale(2, "Branch", 1),
    sale(3, "Main", 2, { activityDate: "2026-11-07", totalSales: 10, costProfit: -10 }),
    adjustment(1, "In", 5),
    adjustment(2, "Out", 2),
  ];
  const details = {
    companyId: 1,
    snapshotToken: "details",
    offset: 0,
    total: items.length,
    items,
    nextOffset: null,
    metadata: {
      generatedAt: "2026-12-10T00:00:00Z",
      period: { startDate: "2026-11-01", endDate: "2026-11-30" },
      summary: metrics(10, 90),
      counts: { stockIn: 2, stockOut: 3, adjustments: 2 },
    },
  };
  const DETAIL = `${REPORT}/detail`;

  it("merges offloads and sales per item, and exports them with the adjustments", async () => {
    const page = openReport(query, { api: (api) => api.get(DETAIL, details) });
    expect(await screen.findByText("2 containers")).toHaveAttribute(
      "title",
      expect.stringMatching(/MSKU1: 6\nMSKU2: 4/)
    );
    expect(page.api.callsTo("GET", DETAIL)[0].query.get("locationIds")).toBe("1");
    expect(screen.getByText(/2 lines · In 5 · Out 2/)).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /ADJ-2 Count Stock Out/ })).toBeInTheDocument();
    const sales = within(screen.getByRole("heading", { name: "Sales" }).closest("section") ?? document.body);
    expect(sales.getByText("2 locations")).toHaveAttribute("title", expect.stringMatching(/Branch: 1\nMain: 3/));
    expect(sales.getByText("Total").closest("tr")).toHaveTextContent("6");
    await exportAs(page, "Export Excel");
    await waitFor(() => expect(files.files).toHaveLength(1), { timeout: 15_000 });
    const { blob, name } = files.files[0];
    expect(name).toBe("stock-flow-detail-November.xlsx");
    const text = async (sheet: string) => (await sheetText(blob, sheet)).join("\n");
    expect(await text("Container Stock In")).toMatch(
      /MSKU1 \(6\), MSKU2 \(4\) \| Branch \(4\), Main \(6\) \| Shirt \| 10 \| 10 \| 100/
    );
    expect(await text("Sales")).toMatch(/Shirt \| 4 \| 20 \| 80 \| 10 \| 40/);
    expect(await text("Stock Adjustments")).toMatch(/ADJ-1 \| Count \| Stock In \| Main \| Shirt \| 5 \| 10 \| 50/);
    expect(await text("Summary")).toMatch(/Closing Stock Qty \| 18/);
  }, 30_000);

  it("filters adjustments by their own columns", async () => {
    const page = openReport(query, { api: (api) => api.get(DETAIL, details) });
    await page.user.click(await screen.findByTestId("stock-flow-adjustments-desktop-direction"));
    const filter = within(await screen.findByRole("dialog", { name: "Direction column filter" }));
    await page.user.click(filter.getByRole("button", { name: "Deselect all" }));
    await page.user.click(filter.getByRole("checkbox", { name: "Stock Out" }));
    await page.user.click(filter.getByRole("button", { name: "Apply" }));
    expect(screen.queryByText("ADJ-1")).toBeNull();
    expect(screen.getByText("ADJ-2")).toBeInTheDocument();
  });

  it("says when a section is empty, and tries again after a failure", async () => {
    const page = openReport(query, { api: (api) => api.get(DETAIL, respond(500, { message: "Too slow" })) });
    expect(await screen.findByText(/Too slow/, {}, { timeout: 8000 })).toBeInTheDocument();
    page.api.get(DETAIL, {
      ...details,
      total: 0,
      items: [],
      metadata: { ...details.metadata, counts: { stockIn: 0, stockOut: 0, adjustments: 0 } },
    });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No direct container offloads found.")).toBeInTheDocument();
    expect(screen.getByText("No stock adjustments found.")).toBeInTheDocument();
    expect(screen.getByText("No sales found.")).toBeInTheDocument();
  });

  it("needs a period", async () => {
    const page = openReport("?view=detail");
    expect(screen.getByText("A valid report period is required.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back to report" }));
    expect(page.path()).toContain("/stock-in-sales-report");
    expect(page.api.callsTo("GET", DETAIL)).toEqual([]);
  });
});
