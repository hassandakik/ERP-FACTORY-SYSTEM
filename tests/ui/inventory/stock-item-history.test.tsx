/**
 * Stock item monthly summary (/stock-items/:id/history) and a month's vouchers
 * (/stock-items/:id/history/:year/:month): quantities, values and totals on
 * screen, drill-down navigation, the export rows, and error/empty states.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import type { OperationalExcelExportInput } from "@/lib/operationalExcelExport";
import StockItemHistory from "@/pages/stock-item-history/StockItemHistory";
import StockItemVouchers from "@/pages/stock-item-vouchers/StockItemVouchers";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const excel = vi.hoisted(() => ({
  exportOperationalWorkbook: vi.fn<(input: OperationalExcelExportInput) => Promise<undefined>>(async () => undefined),
}));
vi.mock("@/lib/operationalExcelExport", () => excel);

const YEAR = new Date().getFullYear();
const ITEM = { id: 11, code: "A1", name: "Apple", uom: "BL" };
const EMPTY_MONTH = { inwardQty: 0, inwardValue: 0, outwardQty: 0, outwardValue: 0, closingQty: 0, closingValue: 0 };

const SUMMARY = {
  stockItem: ITEM,
  year: YEAR,
  monthlyData: [
    { month: 1, monthName: "January", ...EMPTY_MONTH },
    {
      month: 2,
      monthName: "February",
      inwardQty: 1200,
      inwardValue: 3000,
      outwardQty: 200,
      outwardValue: 800,
      closingQty: 1000,
      closingValue: 2500,
    },
  ],
  grandTotal: {
    inwardQty: 1200,
    inwardValue: 3000,
    outwardQty: 200,
    outwardValue: 800,
    closingQty: 1000,
    closingValue: 2500,
  },
};

const VOUCHERS = {
  stockItem: ITEM,
  year: YEAR,
  month: 2,
  monthName: "February",
  transactions: [
    {
      date: "",
      particulars: "Opening Balance",
      vchType: "",
      voucherId: 0,
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
      closingQty: 0,
      closingRate: 0,
      closingValue: 0,
      isOpeningBalance: true,
    },
    {
      date: `${YEAR}-02-03`,
      particulars: "Atlas Imports",
      vchType: "Purchase Import",
      voucherId: 5,
      poId: 31,
      inwardQty: 1200,
      inwardRate: 2.5,
      inwardValue: 3000,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
      closingQty: 1200,
      closingRate: 2.5,
      closingValue: 3000,
    },
    {
      date: `${YEAR}-02-10`,
      particulars: "Walk-in",
      vchType: "POS Sale",
      voucherId: 77,
      isPOS: true,
      posSellingRate: 4,
      posSellingValue: 800,
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: 200,
      outwardRate: 2.5,
      outwardValue: 500,
      closingQty: 1000,
      closingRate: 2.5,
      closingValue: 2500,
    },
  ],
  totals: {
    inwardQty: 1200,
    inwardRate: 2.5,
    inwardValue: 3000,
    outwardQty: 200,
    outwardRate: 4,
    outwardValue: 800,
    closingQty: 1000,
    closingRate: 2.5,
    closingValue: 2500,
  },
};

function openHistory(options: RenderPageOptions = {}) {
  return renderPage(<StockItemHistory />, {
    route: "/stock-items/11/history",
    path: "/stock-items/:id/history",
    ...options,
    api: (api) => {
      api.get("/api/stock-items/:id/monthly-summary", SUMMARY);
      options.api?.(api);
    },
  });
}

function openVouchers(options: RenderPageOptions = {}) {
  return renderPage(<StockItemVouchers />, {
    route: `/stock-items/11/history/${YEAR}/2`,
    path: "/stock-items/:id/history/:year/:month",
    ...options,
    api: (api) => {
      api.get("/api/stock-items/:id/vouchers/:year/:month", VOUCHERS);
      options.api?.(api);
    },
  });
}

function cells(row: HTMLElement): string[] {
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

describe("Stock item monthly summary", () => {
  it("shows each month's movement and the grand total", async () => {
    const page = openHistory();
    expect(await screen.findByTestId("text-item-name")).toHaveTextContent("Apple (A1)");
    const [february] = screen.getAllByTestId("row-month-2");
    expect(cells(february)).toEqual(["February", "1,200", "$ 3,000", "200", "$ 800", "1,000", "$ 2,500"]);
    expect(cells(screen.getAllByTestId("row-month-1")[0])).toEqual(["January", "", "", "", "", "", ""]);
    const total = screen.getByText("Grand Total").closest("tr") as HTMLElement;
    expect(cells(total)).toEqual(["Grand Total", "1,200", "$ 3,000", "200", "$ 800", "1,000", "$ 2,500"]);
    expect(page.api.callsTo("GET", "/api/stock-items/11/monthly-summary")[0].query.get("year")).toBe(String(YEAR));
  });

  it("opens a month with movement but not an empty one", async () => {
    const page = openHistory();
    await screen.findByTestId("text-item-name");
    await page.user.click(screen.getAllByTestId("row-month-1")[0]);
    expect(page.path()).toBe("/stock-items/11/history");
    await page.user.click(screen.getAllByTestId("row-month-2")[0]);
    expect(page.path()).toBe(`/stock-items/11/history/${YEAR}/2`);
  });

  it("reloads the summary for another year", async () => {
    const page = openHistory();
    await screen.findByTestId("text-item-name");
    await page.user.click(screen.getByTestId("select-year"));
    await page.user.click(await screen.findByRole("option", { name: String(YEAR - 1) }));
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/stock-items/11/monthly-summary").at(-1)?.query.get("year")).toBe(
        String(YEAR - 1)
      )
    );
  });

  it("exports the monthly rows with the grand total", async () => {
    const page = openHistory();
    await screen.findByTestId("text-item-name");
    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalled());
    const [workbook] = defined(
      excel.exportOperationalWorkbook.mock.lastCall,
      "...portOperationalWorkbook.mock.lastCall"
    );
    expect(workbook.sheets[0].rows).toEqual([
      { c0: "January", c1: null, c2: null, c3: null, c4: null, c5: null, c6: null },
      { c0: "February", c1: 1200, c2: 3000, c3: 200, c4: 800, c5: 1000, c6: 2500 },
    ]);
    expect(workbook.sheets[0].footer).toEqual({
      c0: "Grand Total",
      c1: 1200,
      c2: 3000,
      c3: 200,
      c4: 800,
      c5: 1000,
      c6: 2500,
    });
  });

  it("offers a retry when the summary cannot load", async () => {
    const page = openHistory({
      api: (api) => api.get("/api/stock-items/:id/monthly-summary", respond(500, { message: "down" })),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get("/api/stock-items/:id/monthly-summary", SUMMARY);
    await page.user.click(retry);
    expect(await screen.findByTestId("text-item-name")).toBeInTheDocument();
  });
});

describe("Stock item vouchers for a month", () => {
  it("lists the month's transactions with POS selling values and totals", async () => {
    openVouchers();
    expect(await screen.findByTestId("text-item-name")).toHaveTextContent(`Apple (A1) - February ${YEAR}`);
    const [pos] = screen.getAllByTestId("row-txn-2");
    expect(cells(pos).slice(1)).toEqual([
      "Walk-in",
      "POS Sale",
      "",
      "$ 0",
      "$ 0",
      "200",
      "$ 4",
      "$ 800",
      "1,000",
      "$ 2.50",
      "$ 2,500",
    ]);
    const totals = screen.getAllByText("Totals")[0].closest("tr") as HTMLElement;
    expect(cells(totals)).toEqual([
      "Totals",
      "",
      "",
      "1,200",
      "$ 2.50",
      "$ 3,000",
      "200",
      "$ 4",
      "$ 800",
      "1,000",
      "$ 2.50",
      "$ 2,500",
    ]);
  });

  it("opens the purchase order behind a transaction", async () => {
    const page = openVouchers();
    await screen.findByTestId("text-item-name");
    await page.user.click(screen.getAllByTestId("link-particulars-1")[0]);
    expect(page.path()).toBe("/purchase-orders/31/edit");
  });

  it("says when the month has no transactions", async () => {
    openVouchers({
      api: (api) => api.get("/api/stock-items/:id/vouchers/:year/:month", { ...VOUCHERS, transactions: [] }),
    });
    expect((await screen.findAllByText("No transactions found for this month")).length).toBeGreaterThan(0);
  });

  it("goes back to the monthly summary and retries a failed load", async () => {
    const page = openVouchers({
      api: (api) => api.get("/api/stock-items/:id/vouchers/:year/:month", respond(500, { message: "down" })),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get("/api/stock-items/:id/vouchers/:year/:month", VOUCHERS);
    await page.user.click(retry);
    await screen.findByTestId("text-item-name");
    await page.user.click(screen.getByRole("button", { name: /back/i }));
    expect(page.path()).toBe("/stock-items/11/history");
  });
});
