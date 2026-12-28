/** From a number to the records behind it, and exporting either. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { ReportTable } from "@shared/factoryIntelligence/report";
import { respond } from "../../pageHarness";
import { captureDownloads, capturePrints, readWorkbook, type SavedFile } from "../downloads";
import {
  asked,
  balePage,
  cellsOf,
  itemsTable,
  kpi,
  openFeature,
  press,
  reportOf,
  serveBales,
  SUITE,
  type FeatureOptions,
} from "./intelligenceWorld";

const checks: ReportTable = {
  id: "checks",
  title: "Checks",
  columns: [
    { id: "label", label: "Check", kind: "text" },
    { id: "amount", label: "Difference", kind: "count", unitKey: "unit" },
    { id: "status", label: "Status", kind: "text" },
    { id: "link", label: "Page", kind: "text", hrefKey: "url" },
  ],
  rows: [
    {
      key: 1,
      label: "Raw material",
      amount: 12.5,
      unit: "KG",
      status: "● Unexplained",
      link: "Stock",
      url: "/factory/raw",
      table: "items",
      basis: "Recorded offloads",
    },
    { key: 2, label: "Sales", amount: -3, unit: "USD", status: "Reconciled", link: null, url: "" },
  ],
  truncated: true,
};
const aging = reportOf("stock-aging", {
  title: "Stock Aging",
  warnings: [{ code: "w", severity: "info" as const, message: "Prices are today's." }],
  kpis: [
    kpi("items", "Items", { table: "items", previous: 90 }),
    kpi("sold", "Sold bales", { href: "/factory/sales", source: "simulated", previous: 80 }),
    kpi("all", "All bales", { value: 120, kind: "bales" }),
  ],
  tables: [itemsTable, checks],
});
const open = (options: FeatureOptions = {}, total = 120) =>
  openFeature("stock-aging", {
    report: aging,
    ...options,
    api: (api) => {
      api.get(`${SUITE}/stock-aging/details`, serveBales(total));
      options.api?.(api);
    },
  });
/** Building a workbook loads the Excel library first, which is slow on a busy machine. */
const savedOnce = (files: SavedFile[]) => waitFor(() => expect(files).toHaveLength(1), { timeout: 20_000 });
const drill = () => screen.findByTestId("intelligence-drill");
const details = (page: ReturnType<typeof open>) => asked(page, "stock-aging/details");

describe("drilling down", () => {
  it("goes from a figure to its table, to the bales of one item, and back", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("kpi-items"));
    const sheet = await drill();
    expect(within(sheet).getByText("How Items is calculated.")).toBeVisible();
    expect(within(sheet).getByText("Previous period: 90")).toBeVisible();
    await page.user.click(within(sheet).getByText("Shirt mix"));
    expect(await within(sheet).findByText("FB00001")).toBeVisible();
    expect(within(sheet).getByRole("heading", { name: "Shirt mix" })).toBeVisible();
    expect(details(page).at(-1)).toEqual({ period: "today", item: "A1", page: "1", pageSize: "50" });
    expect(cellsOf("FB00001", sheet).slice(3)).toEqual(["50.50", "—"]);
    await press(page, "Items", sheet);
    expect(within(sheet).getByText("How Items is calculated.")).toBeVisible();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("intelligence-drill")).not.toBeInTheDocument());
  });

  it("adds pages, searches and sorts on the server", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("kpi-all"));
    const sheet = await drill();
    expect(await within(sheet).findByText("Showing 1–50 of 120 items")).toBeVisible();
    await press(page, "Load more", sheet);
    await within(sheet).findByText("Showing 1–100 of 120 items");
    await press(page, "Load more", sheet);
    expect(await within(sheet).findByText("FB00101")).toBeVisible();
    expect(within(sheet).getByText("FB00001")).toBeVisible();
    expect(within(sheet).queryByRole("button", { name: "Load more" })).toBeNull();
    await page.user.type(within(sheet).getByPlaceholderText(/Search barcode/), "shirt");
    await waitFor(() =>
      expect(details(page).at(-1)).toEqual({ period: "today", search: "shirt", page: "1", pageSize: "50" })
    );
    await press(page, /KG/, sheet);
    await waitFor(() => expect(details(page).at(-1)).toMatchObject({ search: "shirt", sort: "kg", page: "1" }));
  });

  it("links to the page behind a figure, and shows what it was before the simulation", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("kpi-sold"));
    const sheet = await drill();
    expect(within(sheet).getByRole("link", { name: "Open the page behind this number" })).toHaveAttribute(
      "href",
      "/factory/sales"
    );
    expect(within(sheet).getByText("Current: 80")).toBeVisible();
    expect(details(page)).toEqual([]);
  });

  it("opens the table that explains a check, and nothing for a row without records", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("tab-checks"));
    const table = await screen.findByTestId("table-checks");
    expect(cellsOf("Raw material", table).slice(0, 3)).toEqual(["Raw material", "12.50", "● Unexplained"]);
    expect(cellsOf("Sales", table)[1]).toBe("-$3.00");
    expect(within(table).getByRole("link", { name: "Stock" })).toHaveAttribute("href", "/factory/raw");
    expect(screen.getByText(/Only the first rows are listed/)).toBeVisible();
    await page.user.click(within(table).getByText("Sales"));
    expect(screen.queryByTestId("intelligence-drill")).not.toBeInTheDocument();
    await page.user.click(within(table).getByText("Raw material"));
    const sheet = await drill();
    expect(within(sheet).getByText("Recorded offloads")).toBeVisible();
    await page.user.click(within(sheet).getByText("Trouser mix"));
    expect(await within(sheet).findByText("FB00001")).toBeVisible();
    expect(within(sheet).queryByRole("button", { name: "Items" })).not.toBeInTheDocument();
  });

  it("offers to try again when the records cannot be read", async () => {
    let up = false;
    const page = open({
      api: (api) =>
        api.get(`${SUITE}/stock-aging/details`, () =>
          up ? balePage(1, 50, 0) : respond(500, { message: "Database is busy" })
        ),
    });
    await page.user.click(await screen.findByTestId("kpi-all"));
    const sheet = await drill();
    expect(await within(sheet).findByText("Database is busy")).toBeVisible();
    up = true;
    await press(page, "Try again", sheet);
    expect(await within(sheet).findByText("No records match")).toBeVisible();
    expect(within(sheet).getByRole("button", { name: /Export/ })).toBeDisabled();
  });
});

describe("exporting records", () => {
  const exportAll = async (page: ReturnType<typeof open>) => {
    await page.user.click(await screen.findByTestId("kpi-all"));
    const sheet = await drill();
    await within(sheet).findByText("FB00001");
    await press(page, /Export/, sheet);
  };

  it("writes every record of the list, not only the page on screen", async () => {
    const files = captureDownloads();
    const page = open({}, 620);
    await exportAll(page);
    await savedOnce(files);
    expect(details(page).slice(-2)).toEqual([
      { period: "today", page: "1", pageSize: "500" },
      { period: "today", page: "2", pageSize: "500" },
    ]);
    expect(files[0].name).toMatch(/^all-bales.*\.xlsx$/);
    const rows = (await readWorkbook(files[0]))["All bales"].map((row) => row[0]);
    expect(rows.filter((value) => String(value).startsWith("FB"))).toHaveLength(620);
  });

  it("says when the list was too long to export whole", async () => {
    const files = captureDownloads();
    const page = open({
      api: (api) =>
        api.get(`${SUITE}/stock-aging/details`, ({ query }) => ({
          ...{ columns: itemsTable.columns, rows: [{ key: "FB00001" }], total: 10_001 },
          page: Number(query.get("page")),
          pageSize: Number(query.get("pageSize")),
        })),
    });
    await exportAll(page);
    expect(
      await screen.findByText(/^Only the first 10,?000 records were exported$/, {}, { timeout: 20_000 })
    ).toBeVisible();
    expect(files).toHaveLength(1);
    expect(details(page).filter((query) => query.pageSize === "500")).toHaveLength(20);
  });

  it("saves nothing when a page of records is refused", async () => {
    const files = captureDownloads();
    const page = open({
      api: (api) =>
        api.get(`${SUITE}/stock-aging/details`, (request) =>
          request.query.get("pageSize") === "500"
            ? respond(503, { message: "Try later" })
            : { columns: itemsTable.columns, rows: [{ key: "FB00001" }], total: 5, page: 1, pageSize: 50 }
        ),
    });
    await exportAll(page);
    expect(await screen.findByText("Export failed")).toBeVisible();
    expect(files).toEqual([]);
  });
});

describe("exporting the report", () => {
  const choose = async (page: ReturnType<typeof open>, format: string) => {
    await page.user.click(await screen.findByTestId("button-intelligence-export"));
    await page.user.click(await screen.findByRole("menuitem", { name: format }));
  };

  it("writes the visible figures and columns to Excel in the display currency", async () => {
    const files = captureDownloads();
    const page = open({
      preferences: { hidden: ["kpi:sold"] },
      currency: { base: "USD", display: "CFA", rate: 600, selected: "CFA" },
    });
    await choose(page, "Export Excel");
    await savedOnce(files);
    expect(files[0].name).toBe("stock-aging_2026-03-01_2026-03-31.xlsx");
    const book = await readWorkbook(files[0]);
    expect(Object.keys(book)).toEqual(expect.arrayContaining(["Summary", "Items in stock", "Checks"]));
    const flat = (name: string) => book[name].map((row) => row.join("|"));
    expect(flat("Summary").some((row) => row.startsWith("Items|100|90|Recorded|"))).toBe(true);
    expect(flat("Summary").some((row) => row.startsWith("Sold bales"))).toBe(false);
    expect(flat("Items in stock").some((row) => row.startsWith("A1|Shirt mix|Potential Dead Stock|10|300000"))).toBe(
      true
    );
    expect(flat("Items in stock").some((row) => row.includes("Beira"))).toBe(false);
  });

  it("writes a PDF", async () => {
    const files = captureDownloads();
    const page = open();
    await choose(page, "Export PDF");
    await waitFor(() => expect(screen.getByTestId("button-intelligence-export")).toHaveTextContent("Export"));
    await waitFor(() => expect(files.map((file) => file.name)).toEqual(["stock-aging_2026-03-01_2026-03-31.pdf"]));
  });

  it("prints the same tables with their totals, escaping what people typed", async () => {
    const pages = capturePrints();
    const rows = [{ ...itemsTable.rows[0], label: "Shirts <b> & more" }];
    const page = open({ report: { ...aging, tables: [{ ...itemsTable, rows }] } });
    await choose(page, "Print");
    await waitFor(() => expect(pages).toHaveLength(1));
    const printed = new DOMParser().parseFromString(pages[0], "text/html");
    const [summary, items] = Array.from(printed.querySelectorAll("table"));
    expect(printed.querySelector(".title")?.textContent).toBe("Stock Aging");
    expect(printed.body.textContent).toContain("Prices are today's.");
    expect(summary.rows).toHaveLength(4);
    expect(Array.from(items.rows, (row) => Array.from(row.cells, (cell) => cell.textContent).join("|"))).toEqual([
      "Article code|Item|Classification|Bales|Stock cost|Last sale",
      "A1|Shirts <b> & more|Potential Dead Stock|10|$500.00|—",
      "Total|||20|$900.00|",
    ]);
  });

  it("is not offered to someone who may not export", async () => {
    open({ role: "Normal User", permissions: { exp_excel: false } });
    await screen.findByTestId("kpi-items");
    expect(screen.queryByTestId("button-intelligence-export")).not.toBeInTheDocument();
  });
});
