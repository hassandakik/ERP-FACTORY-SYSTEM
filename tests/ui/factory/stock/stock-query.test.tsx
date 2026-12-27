/**
 * Stock Query – Factory: inventory in hand by item, finalized sales by item,
 * the KPI totals and averages, the selected item's locations and sales, the
 * filters sent to the server, CSV export and the load / empty states.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import type { exportOperationalWorkbook as ExportWorkbook } from "@/lib/operationalExcelExport";
import FactoryStockQueryWorkspace from "@/pages/factory/stock-query-workspace/FactoryStockQueryWorkspace";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { ERP_PHONE_LAYOUT_QUERY } from "@/lib/breakpoints";

const viewport = { phone: false };
// Drive the real phone-layout hook through the media query it reads.
const realMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: query === ERP_PHONE_LAYOUT_QUERY && viewport.phone,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = realMatchMedia;
});

const downloadBlob = vi.hoisted(() => vi.fn<(blob: Blob, name: string) => void>());
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob }));
const exportWorkbook = vi.hoisted(() => vi.fn<typeof ExportWorkbook>());
vi.mock("@/lib/operationalExcelExport", () => ({ exportOperationalWorkbook: exportWorkbook }));
afterEach(() => {
  viewport.phone = false;
  vi.unstubAllGlobals();
  downloadBlob.mockReset();
  exportWorkbook.mockReset();
});

const URL = "/api/factory/stock-query-report";
const REPORT = {
  products: [
    {
      id: 7,
      name: "Shirts",
      code: "SH-1",
      categoryId: 10,
      categoryName: "Tops",
      bales: 8,
      kg: 360.5,
      soldBales: 5,
      soldKg: 225,
      salesValue: 1250,
      locations: [
        { id: 11, name: "Main", bales: 6, kg: 270.5 },
        { id: null, name: "Unassigned", bales: 2, kg: 90 },
      ],
    },
    {
      id: 8,
      name: "Pants",
      code: "PT-1",
      categoryId: 20,
      categoryName: "Bottoms",
      bales: 4,
      kg: 1200,
      soldBales: 0,
      soldKg: 0,
      salesValue: 0,
      locations: [],
    },
  ],
  sales: [
    {
      productId: 7,
      orderId: 1,
      invoiceNumber: "INV-1",
      date: "2026-11-02T10:00:00Z",
      containerNumber: "MSKU 1",
      customerId: 3,
      customerName: "Acme",
      qty: 3,
      kg: 135,
      total: 750,
      pricePerBale: 250,
    },
    {
      productId: 7,
      orderId: 2,
      invoiceNumber: "INV-2",
      date: "2026-11-20T10:00:00Z",
      containerNumber: null,
      customerId: 4,
      customerName: "=Bolt",
      qty: 2,
      kg: 90,
      total: 500,
      pricePerBale: 250,
    },
  ],
  locations: [{ id: 11, name: "Main" }],
  customers: [
    { id: 3, name: "Acme" },
    { id: 4, name: "=Bolt" },
  ],
  categories: [
    { id: 10, name: "Tops" },
    { id: 20, name: "Bottoms" },
  ],
  containers: ["MSKU 1"],
};

function openQuery(options: RenderPageOptions = {}) {
  window.history.replaceState(null, "", "/factory/stock-query");
  return renderPage(<FactoryStockQueryWorkspace />, {
    route: "/factory/stock-query",
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get(URL, REPORT);
      options.api?.(api);
    },
  });
}

function cells(row: HTMLElement): string[] {
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

function card(title: string): string {
  return (
    defined(
      defined(screen.getByText(title, { selector: "p" }).parentElement, "...tle, { selector: 'p' }).parentElement")
        .parentElement,
      "...: 'p' }).parentElement!.parentElement"
    ).textContent ?? ""
  );
}

describe("Factory stock query", () => {
  it("shows stock in hand, finalized sales and their averages", async () => {
    const page = openQuery();
    expect(cells(await screen.findByTestId("row-stock-item-7"))).toEqual([
      "ShirtsSH-1",
      "Tops",
      "8",
      "360.5",
      "5",
      "$1,250.00",
    ]);
    expect(cells(screen.getByTestId("row-stock-item-8"))).toEqual(["PantsPT-1", "Bottoms", "4", "1,200", "0", "$0.00"]);
    expect(card("Inventory in hand")).toBe("Inventory in hand1,560.5 kg12 available bales");
    expect(card("Sold quantity")).toBe("Sold quantity5 bales225 kg · finalized");
    expect(card("Avg. selling price")).toBe("Avg. selling price$5.56/kg$250.00 per bale");
    const salesTable = defined(
      screen.getByText("Finalized Sales (by item)").closest("section"),
      "... Sales (by item)').closest('section')"
    );
    expect(within(salesTable).getByText("Filtered total").closest("tr")).toHaveTextContent("Filtered total5$1,250.00");

    // The first item by name is selected; a sale row selects its item.
    expect(screen.getByTestId("row-stock-item-8")).toHaveAttribute("aria-selected", "true");
    await page.user.click(
      defined(within(salesTable).getByText("Acme").closest("tr"), "...able).getByText('Acme').closest('tr')")
    );
    const item = screen.getByTestId("factory-stock-selected-item");
    expect(within(item).getByText("Main").closest("tr")).toHaveTextContent("Main6270.5");
    expect(within(item).getByText("Unassigned").closest("tr")).toHaveTextContent("Unassigned290");
    expect(item).toHaveTextContent("$250.00 / bale");
  });

  it("shows an item without stock or sales, sorts and narrows the items on screen", async () => {
    const page = openQuery();
    await screen.findByTestId("row-stock-item-8");
    const item = screen.getByTestId("factory-stock-selected-item");
    expect(within(item).getByRole("heading", { name: "Pants" })).toBeInTheDocument();
    expect(within(item).getByText("No available inventory")).toBeInTheDocument();
    expect(within(item).getByText("No finalized sales")).toBeInTheDocument();

    await choose(page, "Sort products", "Most stock");
    const order = () => screen.getAllByTestId(/^row-stock-item-/).map((row) => row.dataset.testid);
    expect(order()).toEqual(["row-stock-item-8", "row-stock-item-7"]);
    await choose(page, "Sort products", "Highest sales value");
    expect(order()).toEqual(["row-stock-item-7", "row-stock-item-8"]);

    await page.user.type(screen.getByTestId("input-stock-search"), "bottoms");
    expect(order()).toEqual(["row-stock-item-8"]);
    // Sales of hidden items leave the totals too.
    expect(screen.getByText("No finalized sales in these filters.")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-stock-search"), "zz");
    expect(screen.getByText("No items match these filters.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("filters by category on screen and hides columns", async () => {
    const page = openQuery();
    await screen.findByTestId("row-stock-item-7");
    await choose(page, "Category", "Bottoms");
    expect(screen.queryByTestId("row-stock-item-7")).not.toBeInTheDocument();
    expect(page.api.callsTo("GET", URL)).toHaveLength(1);
    await page.user.click(screen.getByText("Columns"));
    await page.user.click(screen.getByRole("checkbox", { name: "category" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Sales value" }));
    expect(cells(screen.getByTestId("row-stock-item-8"))).toEqual(["PantsPT-1", "4", "1,200", "0"]);
    await page.user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByTestId("row-stock-item-7")).toBeInTheDocument();
  });

  it("sends the location, customer and container filters to the server", async () => {
    const page = openQuery();
    await screen.findByTestId("row-stock-item-7");
    await choose(page, "Location", "Main");
    await choose(page, "Customer (sales)", "Acme");
    await choose(page, "Container (sales)", "MSKU 1");
    await waitFor(() =>
      expect(
        Object.fromEntries(defined(page.api.callsTo("GET", URL).at(-1), "page.api.callsTo('GET', URL).at(-1)").query)
      ).toEqual({
        locationId: "11",
        customerId: "3",
        container: "MSKU 1",
      })
    );
  });

  it("exports the filtered sales to CSV with formula-safe text", async () => {
    const page = openQuery();
    await screen.findByTestId("row-stock-item-7");
    await page.user.click(screen.getByRole("button", { name: /CSV/ }));
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = downloadBlob.mock.calls[0];
    expect(name).toMatch(/factory.stock.query.sales.*\.csv$/);
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()).slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect((await blob.text()).split("\r\n")).toEqual([
      '"Date","Customer","Product","Invoice","Container","Qty (bales)","Weight (kg)","Price / bale","Total"',
      '"2026-11-02T10:00:00Z","Acme","Shirts","INV-1","MSKU 1","3","135","250.00","750.00"',
      '"2026-11-20T10:00:00Z","\'=Bolt","Shirts","INV-2","","2","90","250.00","500.00"',
    ]);
  });

  it("exports the inventory in hand with only the columns shown", async () => {
    exportWorkbook.mockResolvedValue([]);
    const page = openQuery();
    await screen.findByTestId("row-stock-item-7");
    await page.user.click(screen.getByText("Columns"));
    await page.user.click(screen.getByRole("checkbox", { name: "Sold bales" }));
    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByTestId("export-option-excel"));
    await waitFor(() => expect(exportWorkbook).toHaveBeenCalledTimes(1));
    const [sheet] = exportWorkbook.mock.calls[0][0].sheets;
    expect(sheet.columns.map((column) => column.header)).toEqual([
      "Item / Product",
      "Code",
      "Category",
      "Bales",
      "In hand (kg)",
      "Sales value",
    ]);
    expect(sheet.rows).toEqual([
      { c0: "Pants", c1: "PT-1", c2: "Bottoms", c3: 4, c4: 1200, c5: 0 },
      { c0: "Shirts", c1: "SH-1", c2: "Tops", c3: 8, c4: 360.5, c5: 1250 },
    ]);
  });

  it("opens the full product history", async () => {
    const page = openQuery();
    await page.user.click(await screen.findByRole("button", { name: /Full product history/ }));
    expect(page.path()).toBe("/factory/stock-query/8");
  });

  it("shows a load failure and retries", async () => {
    let fail = true;
    const page = openQuery({ api: (api) => api.get(URL, () => (fail ? respond(500, { message: "x" }) : REPORT)) });
    expect(await screen.findByText(/Could not load Stock Query/)).toBeInTheDocument();
    fail = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-stock-item-7")).toBeInTheDocument();
  });

  it("disables the export with no sales", async () => {
    openQuery({ api: (api) => api.get(URL, { ...REPORT, sales: [] }) });
    expect(await screen.findByText("No finalized sales in these filters.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /CSV/ })).toBeDisabled();
    expect(card("Avg. selling price")).toBe("Avg. selling price$0.00/kg$0.00 per bale");
  });
});

describe("Factory stock query column filters", () => {
  async function keepOnly(page: ReturnType<typeof openQuery>, testId: string, label: string, value: string) {
    await page.user.click(screen.getByTestId(testId));
    const picker = await screen.findByRole("dialog", { name: `${label} column filter` });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: value }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
  }

  it.each([
    [false, "location", "Location", "Main"],
    [false, "bales", "Bales", "6"],
    [false, "kg", "KG", "270.5"],
    [true, "location", "Location", "Main"],
    [true, "bales", "Bales", "6"],
    [true, "kg", "KG", "270.5"],
  ] as const)(
    "uses the shared location pilot (phone=%s, %s) without changing inventory totals",
    async (phone, field, label, value) => {
      viewport.phone = phone;
      const page = openQuery();
      await page.user.click(await screen.findByTestId("row-stock-item-7"));
      const item = await screen.findByTestId("factory-stock-selected-item");
      const trigger = `excel-column-${phone ? "mobile" : "desktop"}-${field}`;
      expect(await within(item).findByTestId(trigger)).toBeInTheDocument();
      if (phone) expect(screen.getByTestId("row-stock-item-7")).toHaveAttribute("aria-current", "true");
      await keepOnly(page, trigger, label, value);
      await waitFor(() => expect(within(item).queryByText("Unassigned")).toBeNull());
      expect(within(item).getByText("Main")).toBeInTheDocument();
      expect(card("Inventory in hand")).toBe("Inventory in hand1,560.5 kg12 available bales");
      await page.user.click(within(item).getByRole("button", { name: "Clear all column filters" }));
      expect(within(item).getByText("Unassigned")).toBeInTheDocument();
      expect(page.writes()).toEqual([]);
    }
  );

  it("filters products by category while the KPI cards keep the toolbar scope", async () => {
    const page = openQuery();
    await screen.findByTestId("row-stock-item-7");
    expect(screen.queryByTestId("factory-stock-query-products-desktop-salesValue")).toBeNull();

    await keepOnly(page, "factory-stock-query-products-desktop-category", "Category", "Bottoms");
    await waitFor(() => expect(screen.queryByTestId("row-stock-item-7")).toBeNull());
    expect(screen.getByTestId("row-stock-item-8")).toBeInTheDocument();
    expect(screen.getByTestId("factory-stock-query-products-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(card("Inventory in hand")).toBe("Inventory in hand1,560.5 kg12 available bales");
  });

  it("filters the sales list by customer and the selected item's locations", async () => {
    const page = openQuery();
    await screen.findByTestId("row-stock-item-7");
    await keepOnly(page, "factory-stock-query-sales-desktop-customer", "Customer", "Acme");
    await waitFor(() =>
      expect(screen.getByTestId("factory-stock-query-sales-filtered")).toHaveTextContent("Showing 1 of 2")
    );
    expect(card("Sold quantity")).toBe("Sold quantity5 bales225 kg · finalized");

    await page.user.click(screen.getByTestId("row-stock-item-7"));
    const item = await screen.findByTestId("factory-stock-selected-item");
    await keepOnly(page, "excel-column-desktop-location", "Location", "Main");
    await waitFor(() => expect(within(item).queryByText("Unassigned")).toBeNull());
    expect(within(item).getByText("Main")).toBeInTheDocument();
  });
});
