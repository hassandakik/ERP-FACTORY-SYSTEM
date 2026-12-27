/**
 * Stock Query item detail (/stock-query/:id): purchases, sales and current
 * stock per location with their totals, the date and location filters, and
 * the not-found / error states.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import type { OperationalExcelExportInput } from "@/lib/operationalExcelExport";
import StockItemDetail from "@/pages/StockItemDetail";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const DETAILS = {
  purchases: [
    {
      poNumber: "PO-1",
      poDate: "2026-10-01",
      supplierName: "Atlas",
      containerNumber: "CONT-1",
      quantity: "10",
      rate: "2.5",
      amount: "25",
    },
    {
      poNumber: "PO-2",
      poDate: "2026-10-09",
      supplierName: "Beta",
      containerNumber: null,
      quantity: "5.5",
      rate: "3",
      amount: "16.5",
    },
  ],
  sales: [
    {
      voucherNumber: "S-1",
      saleDate: "2026-11-04",
      locationName: "Warehouse",
      quantity: "3",
      sellingPrice: "5",
      totalSales: "15",
      voucherId: 70,
      posStation: null,
    },
    {
      voucherNumber: "S-2",
      saleDate: "2026-11-05",
      locationName: "Shop",
      quantity: "2",
      sellingPrice: "6",
      totalSales: "12",
      voucherId: 71,
      posStation: 2,
    },
  ],
  inventoryLocations: [
    {
      locationId: 1,
      locationName: "Warehouse",
      locationCode: "WH",
      quantity: "7",
      averageRate: "2.5",
      totalValue: "17.5",
    },
    { locationId: 2, locationName: "Shop", locationCode: "SH", quantity: "4", averageRate: "3", totalValue: "12" },
  ],
};

const excel = vi.hoisted(() => ({
  exportOperationalWorkbook: vi.fn<(input: OperationalExcelExportInput) => Promise<undefined>>(async () => undefined),
}));
vi.mock("@/lib/operationalExcelExport", () => excel);

function openDetail(options: RenderPageOptions & { route?: string } = {}) {
  return renderPage(<StockItemDetail />, {
    route: "/stock-query/11",
    ...options,
    api: (api) => {
      api.get("/api/stock-items/light", [
        { id: 11, code: "A1", name: "Apple", uom: "BL", stockGroupId: 1, active: true },
      ]);
      api.get("/api/stock-items/:id/details", DETAILS);
      options.api?.(api);
    },
  });
}

/** The table in the card headed `title`. */
function table(title: string): HTMLElement {
  let node: HTMLElement | null = screen.getByText(title);
  while (node && !node.querySelector("table")) node = node.parentElement;
  return node?.querySelector("table") as HTMLElement;
}

function footer(title: string): string {
  return within(table(title)).getAllByRole("row").at(-1)?.textContent ?? "";
}

describe("Stock item detail", () => {
  it("shows purchases, sales and stock per location with their totals", async () => {
    const page = openDetail();
    expect(await screen.findByRole("heading", { name: "Apple" })).toBeInTheDocument();
    await screen.findByText("CONT-1");
    expect(screen.getByText("Beta")).toBeInTheDocument();
    expect(footer("Purchases")).toBe("Total15.5$ 41.50");
    expect(footer("Sales")).toBe("Total5$ 27");
    expect(footer("Current Inventory Locations")).toBe("Total11$ 29.50");
    expect(page.api.callsTo("GET", "/api/stock-items/11/details")[0].url).toBe("/api/stock-items/11/details");
  });

  it("filters every location table by one location", async () => {
    const page = openDetail();
    await screen.findByText("CONT-1");
    await page.user.click(screen.getByTestId("button-location-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Shop" }));
    expect(await screen.findByText("Filtering all location-based tables by Shop")).toBeInTheDocument();
    expect(footer("Sales")).toBe("Total2$ 12");
    expect(footer("Current Inventory Locations")).toBe("Total4$ 12");

    await page.user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(footer("Sales")).toBe("Total5$ 27"));
  });

  it("asks the server for the chosen date range", async () => {
    const page = openDetail();
    await screen.findByText("CONT-1");
    await page.user.click(screen.getByTestId("button-date-preset"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Today" }));
    await waitFor(() => {
      const last = page.api.callsTo("GET", "/api/stock-items/11/details").at(-1);
      expect(last?.query.get("from")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(last?.query.get("to")).toBe(last?.query.get("from"));
    });
    expect(screen.getByTestId("button-date-preset")).toHaveTextContent("Today");

    await page.user.click(screen.getByTestId("button-date-preset"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Custom Range..." }));
    await page.user.click(await screen.findByRole("button", { name: "Clear dates" }));
    expect(screen.getByTestId("button-date-preset")).toHaveTextContent("All Time");
  });

  it("opens a sale in the sales editor", async () => {
    const page = openDetail();
    await screen.findByText("CONT-1");
    await page.user.click(within(table("Sales")).getAllByRole("row")[1]);
    expect(page.path()).toBe("/pos/edit/70");
  });

  it("opens a sale made at a POS station in the POS daybook", async () => {
    const page = openDetail();
    await screen.findByText("CONT-1");
    await page.user.click(within(table("Sales")).getAllByRole("row")[2]);
    expect(page.path()).toBe("/pos-daybook?date=2026-11-05&voucherId=71");
  });

  it("says when the item does not exist", async () => {
    openDetail({ api: (api) => api.get("/api/stock-items/:id/details", respond(404, { message: "Not found" })) });
    expect(await screen.findByText("Stock item not found")).toBeInTheDocument();
  });

  it("shows empty sections for an item with no history", async () => {
    openDetail({
      api: (api) => api.get("/api/stock-items/:id/details", { purchases: [], sales: [], inventoryLocations: [] }),
    });
    expect(await screen.findByText("No purchase history")).toBeInTheDocument();
    expect(screen.getByText("No sales history for this location")).toBeInTheDocument();
    expect(screen.getByText("No inventory at this location")).toBeInTheDocument();
  });

  it("offers a retry when the details cannot load", async () => {
    const page = openDetail({
      api: (api) => api.get("/api/stock-items/:id/details", respond(500, { message: "Details offline" })),
    });
    expect(await screen.findByText("Details offline")).toBeInTheDocument();
    page.api.get("/api/stock-items/:id/details", DETAILS);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("CONT-1")).toBeInTheDocument();
  });

  it("goes back to the Stock Query list", async () => {
    const page = openDetail({ route: "/stock-query/11?from=daybook" });
    await screen.findByText("CONT-1");
    await page.user.click(screen.getByTestId("button-back-to-stock-query"));
    expect(page.path()).toBe("/daybook");
  });

  it("exports purchases, sales and stock by location with their totals", async () => {
    const page = openDetail();
    await screen.findByText("CONT-1");
    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalled());
    const [workbook] = defined(
      excel.exportOperationalWorkbook.mock.lastCall,
      "...portOperationalWorkbook.mock.lastCall"
    );
    // Each total sits under its own column (the amount totals used to land under Rate).
    expect(workbook.sheets.map((sheet) => [sheet.name, sheet.rows, sheet.footer])).toEqual([
      [
        "Purchases",
        [
          { c0: "CONT-1", c1: 10, c2: 2.5, c3: 25 },
          { c0: "Beta", c1: 5.5, c2: 3, c3: 16.5 },
        ],
        { c0: "Total", c1: 15.5, c2: null, c3: 41.5 },
      ],
      [
        "Sales",
        [
          { c0: "04/11/2026", c1: "Warehouse", c2: 3, c3: 5, c4: 15 },
          { c0: "05/11/2026", c1: "Shop", c2: 2, c3: 6, c4: 12 },
        ],
        { c0: "Total", c1: null, c2: 5, c3: null, c4: 27 },
      ],
      [
        "Inventory Locations",
        [
          { c0: "Warehouse", c1: 7, c2: 2.5, c3: 17.5 },
          { c0: "Shop", c1: 4, c2: 3, c3: 12 },
        ],
        { c0: "Total", c1: 11, c2: null, c3: 29.5 },
      ],
    ]);
  });
});
