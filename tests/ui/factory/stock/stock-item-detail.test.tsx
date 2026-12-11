/**
 * Stock Query → one product's history: current stock by location, pressed
 * bales, finalized sales and bales on the way, each with its totals; plus the
 * empty, failed and unknown-product states and the way back.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import type { exportOperationalWorkbook as ExportWorkbook } from "@/lib/operationalExcelExport";
import FactoryStockItemDetail from "@/pages/factory/stock-item-detail/FactoryStockItemDetail";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const exportWorkbook = vi.hoisted(() => vi.fn<typeof ExportWorkbook>());
vi.mock("@/lib/operationalExcelExport", () => ({ exportOperationalWorkbook: exportWorkbook }));
afterEach(() => {
  exportWorkbook.mockReset();
});

const URL = "/api/factory/bale-product-detail/7";
const DETAIL = {
  product: { id: 7, name: "Shirts", articleCode: "SH-1" },
  currentStock: {
    totalQty: 8,
    totalWeight: 360.456,
    locations: [
      { locationId: 11, locationName: "Main", qty: 6, totalWeight: 270.4 },
      { locationId: 12, locationName: "Yard", qty: 2, totalWeight: 90.056 },
    ],
  },
  pressed: [
    { date: "2026-11-01", qty: 5, totalWeight: 225.5, totalCost: 40 },
    { date: "2026-11-03", qty: 3, totalWeight: 135, totalCost: 24 },
  ],
  sales: [
    {
      orderId: 1,
      invoiceNumber: "INV-1",
      orderDate: "2026-11-10",
      containerNumber: "MSKU 1",
      customerName: "Acme",
      qty: 3,
      pricePerBale: "250.5",
      total: "751.5",
      status: "FINALIZED",
    },
  ],
  loaded: [
    {
      orderId: 2,
      invoiceNumber: "INV-2",
      orderDate: "2026-11-20",
      containerNumber: null,
      customerName: "Bolt",
      qty: 2,
      total: "500",
      status: "LOADING",
    },
  ],
};

function openDetail(route = "/factory/stock-query/7", options: RenderPageOptions = {}) {
  return renderPage(<FactoryStockItemDetail />, {
    route,
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get(URL, DETAIL);
      options.api?.(api);
    },
  });
}

function texts(testId: string): string[] {
  return within(screen.getByTestId(testId))
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

function footerOf(title: string): string {
  const card = screen.getByText(title).closest(".rounded-xl, [class*='card']") ?? document.body;
  return card.querySelector("tfoot")?.textContent ?? "";
}

describe("Factory stock item history", () => {
  it("shows current stock, pressed, sold and loading bales with totals", async () => {
    openDetail();
    expect(await screen.findByRole("heading", { name: "Shirts" })).toBeInTheDocument();
    expect(screen.getByText("SH-1")).toBeInTheDocument();
    expect(screen.getByTestId("text-current-stock-qty")).toHaveTextContent("8");
    expect(screen.getByTestId("text-current-stock-weight")).toHaveTextContent("360.46");
    expect(texts("row-stock-location-12")).toEqual(["Yard", "2", "90.06"]);
    expect(texts("row-pressed-0")[1]).toBe("5");
    expect(texts("row-pressed-0")[2]).toBe("225.5");
    expect(texts("row-sale-0").slice(1)).toEqual(["Acme", "INV-1", "3", "250.5", "751.5"]);
    expect(texts("row-loaded-0")).toEqual(["INV-2", "Bolt", "—", "2", "500"]);
    expect(footerOf("Pressed / Printed")).toBe("Total8360.5");
    expect(footerOf("Current Stock")).toBe("Total8360.46");
  });

  it("exports stock, pressing, sales and loading as worksheets with totals", async () => {
    exportWorkbook.mockResolvedValue([]);
    const page = openDetail();
    await screen.findByRole("heading", { name: "Shirts" });
    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByTestId("export-option-excel"));
    await waitFor(() => expect(exportWorkbook).toHaveBeenCalledTimes(1));
    const { title, sheets } = exportWorkbook.mock.calls[0][0];
    expect(title).toBe("Shirts Stock Detail");
    expect(sheets.map((sheet) => sheet.name)).toEqual(["Current Stock", "Pressed", "Sales", "Loaded (On The Way)"]);
    expect(sheets.map((sheet) => sheet.columns.map((column) => column.header))).toEqual([
      ["Location", "Bales", "Weight (kg)"],
      ["Date", "Qty", "Weight (kg)"],
      ["Date", "Customer", "Invoice", "Qty", "Price/Bale", "Total"],
      ["Invoice", "Customer", "Container", "Qty", "Total"],
    ]);
    expect(sheets[0].rows).toEqual([
      { c0: "Main", c1: 6, c2: 270.4 },
      { c0: "Yard", c1: 2, c2: 90.06 },
    ]);
    expect(sheets[2].rows[0]).toMatchObject({ c1: "Acme", c2: "INV-1", c3: 3, c4: 250.5, c5: 751.5 });
    expect(sheets[3].rows).toEqual([{ c0: "INV-2", c1: "Bolt", c2: "—", c3: 2, c4: 500 }]);
    expect(sheets.map((sheet) => sheet.footer)).toEqual([
      { c0: "Total", c1: 8, c2: 360.46 },
      { c0: "Total", c1: 8, c2: 360.5 },
      { c0: "Total", c1: null, c2: null, c3: 3, c4: null, c5: 751.5 },
      { c0: "Total", c1: null, c2: null, c3: 2, c4: 500 },
    ]);
  });

  it("says when a product has no stock, pressing, sales or loading", async () => {
    openDetail("/factory/stock-query/7", {
      api: (api) =>
        api.get(URL, {
          ...DETAIL,
          currentStock: { totalQty: 0, totalWeight: 0, locations: [] },
          pressed: [],
          sales: [],
          loaded: [],
        }),
    });
    expect(await screen.findByText("No bales currently in stock")).toBeInTheDocument();
    expect(screen.getByText("No stock entries yet")).toBeInTheDocument();
    expect(screen.getByText("No sales recorded")).toBeInTheDocument();
    expect(screen.getByText("No bales currently in loading")).toBeInTheDocument();
  });

  it("shows a load failure and goes back to the stock query", async () => {
    const page = openDetail("/factory/stock-query/7", {
      api: (api) => api.get(URL, respond(404, { message: "Product not found" })),
    });
    expect(await screen.findByText("Failed to load product details.")).toBeInTheDocument();
    await page.user.click(screen.getAllByTestId("button-back")[0]);
    expect(page.path()).toBe("/factory/stock-query");
    expect(page.writes()).toEqual([]);
  });

  it("says when the address names no product", async () => {
    const page = openDetail("/factory/stock-query/abc");
    expect(await screen.findByText("Product not found")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back" }));
    expect(page.path()).toBe("/factory/stock-query");
  });
});
