/**
 * Location Inventory "View All Stock": every item's quantity per location with
 * all-location totals, the Excel export of exactly those rows, and the stock
 * movement dialog (monthly summary and a month's transactions).
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { defined } from "@shared/defined";
import type { OperationalExcelExportInput } from "@/lib/operationalExcelExport";
import { respond } from "../pageHarness";
import type { RenderPageOptions } from "../pageHarness";
import { APPLE, COAT, openLocationInventory, PEAR, SHOP, stockRow } from "./locationInventoryPage";

const excel = vi.hoisted(() => ({
  exportOperationalWorkbook: vi.fn<(input: OperationalExcelExportInput) => Promise<undefined>>(async () => undefined),
}));
vi.mock("@/lib/operationalExcelExport", () => excel);

const SHOP_APPLE = stockRow({
  ...APPLE,
  locationId: SHOP.id,
  locationName: SHOP.name,
  quantity: "6",
  averageRate: "3.5",
  totalValue: "21.00",
});
const SHOP_PEAR = { ...PEAR, locationId: SHOP.id, locationName: SHOP.name };

const MOVEMENT = {
  months: [
    {
      year: 2026,
      month: 11,
      monthName: "November",
      openingQty: 10,
      openingRate: 2.5,
      openingValue: 25,
      inwardQty: 6,
      inwardRate: 3.5,
      inwardValue: 21,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
      closingQty: 16,
      closingRate: 2.875,
      closingValue: 46,
    },
  ],
  grandTotal: { inwardQty: 6, inwardValue: 21, outwardQty: 0, outwardValue: 0, closingQty: 16, closingValue: 46 },
};

const DRILL = {
  transactions: [
    {
      date: "2026-11-04",
      particulars: "Atlas Traders",
      vchType: "Sales",
      voucherId: 77,
      poId: null,
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: 2,
      outwardRate: 4,
      outwardValue: 8,
      isPOS: false,
      posSellingRate: 0,
      posSellingValue: 0,
      closingQty: 14,
      closingRate: 2.875,
      closingValue: 40.25,
      isOpeningBalance: false,
    },
  ],
  totals: { inwardQty: 0, inwardRate: 0, inwardValue: 0, outwardQty: 2, outwardRate: 4, outwardValue: 8 },
};

async function openAllStock(options: RenderPageOptions = {}) {
  const page = openLocationInventory({
    ...options,
    api: (api) => {
      // Two pages: the page asks for the rest in parallel once it sees totalPages.
      api.get("/api/inventory", ({ query }) =>
        query.get("page") === "1" ? { data: [APPLE, COAT], totalPages: 2 } : { data: [SHOP_APPLE, SHOP_PEAR] }
      );
      api.get("/api/inventory/movement", MOVEMENT);
      api.get("/api/inventory/movement/drill", DRILL);
      options.api?.(api);
    },
  });
  await page.user.click(await screen.findByTestId("button-view-all-stock"));
  return page;
}

function rowCells(testId: string): string[] {
  return within(screen.getByTestId(testId))
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.trim() ?? "");
}

describe("Location Inventory – all stock", () => {
  it("combines every page of stock into per-location quantities and all-location totals", async () => {
    const page = await openAllStock();
    expect(await screen.findByTestId("row-allstock-11")).toBeInTheDocument();
    expect(rowCells("row-allstock-11")).toEqual(["Apple", "Summer", "6", "10", "16", "$ 2.88", "$ 46"]);
    expect(rowCells("row-allstock-21")).toEqual(["Coat", "Winter", "—", "-2", "-2", "—", "$ -60"]);
    expect(screen.queryByTestId("row-allstock-13")).toBeNull();
    expect(screen.getByText("total value").previousElementSibling).toHaveTextContent("$ -14");
    expect(page.api.callsTo("GET", "/api/inventory").map((call) => call.query.get("page"))).toEqual(["1", "2"]);
  });

  it("swaps the per-location columns for the sales comparison in MHD View, and back", async () => {
    const sales = { sold: 8, stock: 14, gross: 8, revenue: 240, average: 30, minSellingPrice: 20, maxSellingPrice: 35 };
    const page = await openAllStock({
      api: (api) =>
        api.get("/api/reports/item-market-analysis", ({ query }) => {
          const companyId = Number(query.get("companyIds"));
          return { sourceCompanyId: companyId, items: { 11: { [companyId]: 11 } }, performance: { 11: sales } };
        }),
    });
    const headings = () =>
      within(screen.getByRole("table"))
        .getAllByRole("columnheader")
        .map((heading) => heading.textContent?.trim());
    await screen.findByTestId("row-allstock-11");
    const perLocation = headings();
    expect(perLocation).toEqual(expect.arrayContaining(["Filter Shop B", "Filter Warehouse A", "Total Value"]));
    await page.user.click(screen.getByRole("button", { name: "MHD View" }));
    expect(headings()).toEqual([
      "Filter Item Name",
      "Avg Cost",
      "Filter Total Quantity",
      "Proforma Qty",
      "Beirut FactoryStock in hand (BL)",
      "Qty Sold",
      "Avg Selling Price",
      "Lowest Selling Price",
      "Highest Selling Price",
    ]);
    await waitFor(() => expect(rowCells("row-allstock-11")[5]).toBe("8"));
    expect(rowCells("row-allstock-11").slice(0, 3)).toEqual(["Apple", "$ 2.88", "16"]);
    await page.user.click(screen.getByRole("button", { name: "MHD View" }));
    expect(headings()).toEqual(perLocation);
  });

  it("reconciles the on-screen and exported totals to stored signed stock values", async () => {
    excel.exportOperationalWorkbook.mockClear();
    const page = await openAllStock({
      api: (api) =>
        api.get("/api/inventory", {
          data: [
            { ...APPLE, averageRate: "2.499", totalValue: "25.02" },
            { ...COAT, averageRate: "40", totalValue: "-60.01" },
            stockRow({
              stockItemId: 55,
              stockItemName: "Mirror",
              quantity: "2",
              averageRate: "10",
              totalValue: "20.00",
              excludedFromFinancialStock: true,
            }),
            stockRow({
              stockItemId: 56,
              stockItemName: "Wrong-sign row",
              quantity: "2",
              averageRate: "10",
              totalValue: "-5.00",
            }),
          ],
          totalPages: 1,
        }),
    });
    expect(await screen.findByTestId("row-allstock-11")).toHaveTextContent("$ 25.02");
    expect(screen.getByTestId("row-allstock-21")).toHaveTextContent("$ -60.01");
    expect(screen.getByText("total value").previousElementSibling).toHaveTextContent("$ -34.99");
    await page.user.click(screen.getByTestId("button-export-location-inventory"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalledTimes(1));
    const [workbook] = excel.exportOperationalWorkbook.mock.calls[0];
    const [sheet] = workbook.sheets;
    const valueColumn = defined(
      sheet.columns.find((column) => column.header === "Total Value"),
      "the Total Value column"
    );
    expect(sheet.footer?.[valueColumn.key]).toBe(-34.99);
    excel.exportOperationalWorkbook.mockClear();
  });

  it("filters by search and goes back to the locations", async () => {
    const page = await openAllStock();
    await screen.findByTestId("row-allstock-11");
    await page.user.type(screen.getByTestId("input-all-stock-search"), "coat");
    await waitFor(() => expect(screen.queryByTestId("row-allstock-11")).toBeNull());
    await page.user.type(screen.getByTestId("input-all-stock-search"), "zzz");
    expect(await screen.findByText("No matching items")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("2 of 2 locations")).toBeInTheDocument();
  });

  it("says when no stock has been recorded", async () => {
    await openAllStock({ api: (api) => api.get("/api/inventory", []) });
    expect(await screen.findByText("No stock found")).toBeInTheDocument();
  });

  it("exports exactly the rows on screen with their totals", async () => {
    const page = await openAllStock();
    await screen.findByTestId("row-allstock-11");
    await page.user.click(screen.getByTestId("button-export-location-inventory"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));

    await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalledTimes(1));
    const [workbook] = excel.exportOperationalWorkbook.mock.calls[0];
    const [sheet] = workbook.sheets;
    expect(sheet.columns.map((column) => column.header)).toEqual([
      "Item Name",
      "Stock Group",
      "Category",
      "Shop B",
      "Warehouse A",
      "Total",
      "Avg Cost",
      "Total Value",
    ]);
    expect(sheet.rows).toEqual([
      { c0: "Coat", c1: "Clothes", c2: "Winter", c3: 0, c4: -2, c5: -2, c6: null, c7: -60 },
      { c0: "Apple", c1: "Fruit", c2: "Summer", c3: 6, c4: 10, c5: 16, c6: 2.875, c7: 46 },
    ]);
    expect(sheet.footer).toEqual({
      c0: "Total (2 items)",
      c1: null,
      c2: null,
      c3: 6,
      c4: 8,
      c5: 14,
      c6: null,
      c7: -14,
    });
  });

  it("shows an item's monthly movement and a month's transactions", async () => {
    const page = await openAllStock();
    await page.user.click(await screen.findByTestId("button-allstock-name-11"));
    const dialog = await screen.findByRole("dialog", { name: /Stock Movement/ });
    const month = await within(dialog).findByTestId("row-sm-month-11");
    expect(rowCells("row-sm-month-11")).toEqual([
      "November",
      "10",
      "2.50",
      "$ 25",
      "6",
      "3.50",
      "$ 21",
      "—",
      "—",
      "—",
      "16",
      "2.88",
      "$ 46",
    ]);
    const [movement] = page.api.callsTo("GET", "/api/inventory/movement");
    expect(movement.query.get("stockItemId")).toBe("11");
    expect(movement.query.get("locationId")).toBeNull();

    await page.user.click(month);
    expect(await within(dialog).findByTestId("row-drill-txn-0")).toHaveTextContent("Atlas Traders");
    expect(
      within(dialog).getByRole("toolbar", { name: "Stock movement transaction column controls" })
    ).toBeInTheDocument();
    expect(within(dialog).getByTestId("stock-movement-drill-outwardRate")).toHaveAccessibleName(
      /Outward Selling Price/
    );
    expect(rowCells("row-drill-txn-0").slice(3)).toEqual(["—", "—", "—", "2", "$ 4", "$ 8", "14", "$ 2.88", "$ 40.25"]);
    const [drill] = page.api.callsTo("GET", "/api/inventory/movement/drill");
    // The month drill keeps the dialog's period, the same range the movement report asked for.
    const period = { startDate: movement.query.get("startDate"), endDate: movement.query.get("endDate") };
    expect(period.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Object.fromEntries(drill.query)).toEqual({ stockItemId: "11", year: "2026", month: "11", ...period });

    await page.user.click(within(dialog).getByTestId("button-sm-back-to-months"));
    expect(await within(dialog).findByTestId("row-sm-month-11")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("button-sm-open-full"));
    expect(page.path()).toBe("/stock-items/11/monthly-summary");
  });

  it("filters complete months by the displayed weighted Stock Out selling price", async () => {
    const december = {
      ...MOVEMENT.months[0],
      month: 12,
      monthName: "December",
      outwardQty: 3,
      outwardValue: 6,
      soldQty: 2,
      soldValue: 10,
    };
    const page = await openAllStock({
      api: (api) => api.get("/api/inventory/movement", { ...MOVEMENT, months: [MOVEMENT.months[0], december] }),
    });
    await page.user.click(await screen.findByTestId("button-allstock-name-11"));
    const dialog = await screen.findByRole("dialog", { name: /Stock Movement/ });
    await within(dialog).findByTestId("row-sm-month-12");
    await page.user.click(within(dialog).getByTestId("stock-movement-dialog-outwardRate"));
    const picker = await screen.findByRole("dialog", { name: "Stock Out Selling Price column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: "5" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(within(dialog).getByTestId("row-sm-month-12")).toBeInTheDocument();
    expect(within(dialog).queryByTestId("row-sm-month-11")).toBeNull();
    expect(within(dialog).getByText("Total").closest("tr")).toHaveTextContent("6");
  });

  it("opens one location's movement and its full history", async () => {
    const page = await openAllStock();
    await screen.findByTestId("row-allstock-11");
    await page.user.click(within(screen.getByTestId("row-allstock-11")).getByTitle("View movement at Shop B"));
    const dialog = await screen.findByRole("dialog", { name: /Stock Movement/ });
    expect(within(dialog).getByText("Shop B")).toBeInTheDocument();
    await within(dialog).findByTestId("row-sm-month-11");
    expect(page.api.callsTo("GET", "/api/inventory/movement")[0].query.get("locationId")).toBe("6");

    await page.user.click(within(dialog).getByTestId("button-sm-open-full"));
    expect(page.path()).toBe("/locations/6/stock-items/11/history");
  });

  it("offers a retry when the movement cannot load", async () => {
    const page = await openAllStock({
      api: (api) => api.get("/api/inventory/movement", respond(500, { message: "down" })),
    });
    await page.user.click(await screen.findByTestId("button-allstock-name-21"));
    const dialog = await screen.findByRole("dialog", { name: /Stock Movement/ });
    page.api.get("/api/inventory/movement", { months: [], grandTotal: MOVEMENT.grandTotal });
    await page.user.click(await within(dialog).findByRole("button", { name: "Try again" }));
    expect(await within(dialog).findByText("No stock movement for this period")).toBeInTheDocument();
  });
});
