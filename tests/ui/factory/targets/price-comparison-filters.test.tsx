/**
 * An invoice compared with current selling prices: the lines are filtered and
 * sorted, the totals follow the filter, the export carries both, and refresh
 * reads the prices again. A failed settings read offers a retry.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FactoryDocumentPriceComparison from "@/pages/factory/document-price-comparison/FactoryDocumentPriceComparison";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const COMPANY = { id: 7, name: "Dakzo Factory", code: "DF" };
const invoice = {
  id: 9,
  companyId: 7,
  invoiceNumber: "INV-9",
  lines: [
    { articleCode: "A1", baleName: "Shirts", qty: "2", totalPrice: "200" },
    { articleCode: "B2", baleName: "Jeans", qty: "3", totalPrice: "150" },
    { articleCode: "C3", baleName: "Coats", qty: "1", totalPrice: "80" },
    { articleCode: "GONE", baleName: "Retired", qty: "1", totalPrice: "10" },
  ],
};
const catalog = [
  { companyId: 7, articleCode: "A1", sellingPrice: "120", categoryId: 1, active: true },
  { companyId: 7, articleCode: "B2", sellingPrice: "40", categoryId: 2, active: true },
  { companyId: 7, articleCode: "C3", sellingPrice: "80", categoryId: 2, active: true },
];

function mount(api?: RenderPageOptions["api"]) {
  return renderPage(<FactoryDocumentPriceComparison kind="invoice" id={9} />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    company: COMPANY,
    api: (fake) => {
      fake.get("/api/factory/settings", { hideSellingPrice: false });
      fake.get("/api/factory/categories", [
        { id: 1, name: "Cream" },
        { id: 2, name: "Number 1" },
      ]);
      fake.get("/api/factory/customer-orders/9", invoice);
      fake.get("/api/factory/bale-products", catalog);
      api?.(fake);
    },
  });
}

const lines = () =>
  within(screen.getByRole("region", { name: "Price comparison details", hidden: true }))
    .getAllByRole("row", { hidden: true })
    .slice(1, -1)
    .map((row) => within(row).getAllByRole("cell", { hidden: true })[0].textContent);

describe("Invoice price comparison", () => {
  it("filters by outcome, status and category, and clears one or all filters", async () => {
    const page = mount();
    await screen.findByText("Price comparison — INV-9");
    expect(lines()).toEqual(["A1", "B2", "C3", "GONE"]);

    await page.user.click(screen.getByRole("button", { name: "Outcome: All outcomes" }));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Profit / positive" }));
    expect(lines()).toEqual(["A1"]);
    expect(
      screen.getByText(/Filtered totals below · Full document matched gain \/ shortfall: \$10\.00/)
    ).toBeInTheDocument();
    await page.user.click(screen.getByRole("menuitemcheckbox", { name: "Loss / negative" }));
    expect(lines()).toEqual(["A1", "B2"]);
    await page.user.click(screen.getByRole("menuitemcheckbox", { name: "Profit / positive" }));
    expect(lines()).toEqual(["B2"]);
    await page.user.click(screen.getByRole("menuitemcheckbox", { name: "All outcomes" }));
    await page.user.keyboard("{Escape}");
    expect(lines()).toHaveLength(4);

    await page.user.click(screen.getByRole("button", { name: "Category: All categories" }));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Number 1" }));
    await page.user.keyboard("{Escape}");
    expect(await screen.findByRole("button", { name: "Category: Number 1" })).toBeInTheDocument();
    expect(lines()).toEqual(["B2", "C3"]);
    await page.user.type(screen.getByRole("searchbox"), "coat");
    expect(lines()).toEqual(["C3"]);
    await page.user.click(screen.getByRole("button", { name: "Clear all filters" }));
    expect(lines()).toHaveLength(4);
  });

  it("sorts either way and exports the shown lines with the matched total", async () => {
    const files = captureDownloads();
    const page = mount((fake) =>
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: COMPANY.name,
      })
    );
    await screen.findByText("Price comparison — INV-9");
    expect(screen.getByRole("combobox", { name: "Sort direction" })).toBeDisabled();
    await page.user.click(screen.getByRole("combobox", { name: "Sort by" }));
    await page.user.click(await screen.findByRole("option", { name: "Item name" }));
    expect(lines()).toEqual(["C3", "B2", "GONE", "A1"]);
    await page.user.click(screen.getByRole("combobox", { name: "Sort direction" }));
    await page.user.click(await screen.findByRole("option", { name: "Descending / Z–A" }));
    expect(lines()).toEqual(["A1", "GONE", "B2", "C3"]);

    await page.user.click(screen.getByTestId("button-export-price-comparison"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(files).toHaveLength(1), { timeout: 15_000 });
    const rows = await workbookRows(files[0]);
    const header = rows.findIndex((row) => row.includes("Article"));
    expect(rows[header].slice(0, 11)).toEqual([
      "Article",
      "Item",
      "Qty",
      "Invoice Price",
      "Selling Price",
      "Invoice Value",
      "Selling Value",
      "Gain / shortfall",
      "Difference / bale",
      "Category",
      "Status",
    ]);
    expect(rows[header + 1].slice(0, 10)).toEqual(["A1", "Shirts", 2, 100, 120, 200, 240, 40, 20, "Cream"]);
    const total = defined(
      rows.find((row) => row.some((cell) => String(cell).includes("MATCHED TOTAL"))),
      "the total row"
    );
    expect(total).toEqual(expect.arrayContaining([430, 440, 10, "Partial"]));
  }, 60_000);

  it("reads the prices again on refresh", async () => {
    let price = "120";
    const page = mount((fake) =>
      fake.get("/api/factory/bale-products", () => [{ ...catalog[0], sellingPrice: price }, catalog[1], catalog[2]])
    );
    await screen.findByText("Price comparison — INV-9");
    price = "100";
    await page.user.click(screen.getByRole("button", { name: "Refresh prices" }));
    await waitFor(() => expect(screen.getAllByText("-$30.00")).not.toHaveLength(0));
  });

  it("retries after the settings could not be read", async () => {
    let fail = true;
    const page = mount((fake) =>
      fake.get("/api/factory/settings", () => (fail ? respond(500, { message: "Down" }) : { hideSellingPrice: false }))
    );
    expect(await screen.findByText("Unable to load comparison settings", {}, { timeout: 5000 })).toBeInTheDocument();
    fail = false;
    await page.user.click(screen.getAllByRole("button", { name: "Refresh prices" })[0]);
    expect(await screen.findByText("Price comparison — INV-9")).toBeInTheDocument();
  });
});
