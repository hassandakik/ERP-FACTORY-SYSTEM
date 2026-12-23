/**
 * Factory Overview → Production details: the category / product breakdown,
 * the mix batch table and its read-only batch dialog, the Excel export of
 * both (only the file save mocked), hidden costs, and the access states.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { readFromBuffer } from "@/lib/excelHelper";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { respond } from "../../pageHarness";
import { REPORT, openOverview } from "./productionOverviewFixtures";

const mocks = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: mocks.downloadBlob }));
beforeEach(() => mocks.downloadBlob.mockReset());

async function expand(page: ReturnType<typeof openOverview>, card: string, title: string) {
  await page.user.click(within(await screen.findByTestId(card)).getByText(title));
  return screen.getByTestId(card);
}

describe("Production breakdown", () => {
  it("lists categories with wipers and garbage, expanding to their products", async () => {
    const page = openOverview();
    await screen.findByTestId("text-production-value");
    const card = await expand(page, "card-category-breakdown", "Production by Category");
    expect(card).toHaveTextContent("3 categories · 3 products");
    const summer = within(card).getByTestId("section-category-summer");
    expect(summer).toHaveTextContent("Summer1 products201,800 kg$2,400");
    expect(within(card).getByTestId("section-category-wipers-&-garbage")).toHaveTextContent(
      "Wipers & Garbage1 products4200.5 kg$300"
    );
    // Totals: 30 bales + 4 wipers/garbage, 2,700 + 200.5 kg, $3,900 + $300
    expect(card).toHaveTextContent("Totals342,900.5 kg$4,200");
    await page.user.click(within(summer).getByRole("button", { name: /Summer/ }));
    const row = within(summer).getByTestId("row-product-SUM-A");
    expect(within(summer).getByText("Selling / Bale")).toBeInTheDocument();
    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["SUM-A", "Summer Mix A", "20", "1,800 kg", "$120", "$2,400"]);
    // Clicking an open category closes it again.
    await page.user.click(within(summer).getByRole("button", { name: /Summer/ }));
    expect(within(summer).queryByTestId("row-product-SUM-A")).toBeNull();
    await page.user.click(within(card).getByTestId("button-toggle-all-categories"));
    expect(within(card).getByTestId("row-product-WIP-1")).toBeInTheDocument();
    expect(within(card).getByTestId("button-toggle-all-categories")).toHaveTextContent("Collapse All");
    await page.user.click(within(card).getByTestId("button-toggle-all-categories"));
    expect(within(card).queryByTestId("row-product-SUM-A")).toBeNull();
  });

  it("filters categories and their products by column, with totals over the rows shown", async () => {
    const page = openOverview();
    await screen.findByTestId("text-production-value");
    const card = await expand(page, "card-category-breakdown", "Production by Category");
    const keepOnly = async (testId: string, value: string) => {
      await page.user.click(within(card).getByTestId(testId));
      const menu = within(await screen.findByRole("dialog"));
      await page.user.click(await menu.findByRole("button", { name: "Deselect all" }));
      await page.user.click(menu.getByRole("checkbox", { name: value }));
      await page.user.click(menu.getByRole("button", { name: "Apply" }));
    };
    for (const [field, value] of [
      ["quantity", "20"],
      ["weight", "1800"],
      ["value", "2400"],
      ["category", "Summer"],
    ]) {
      await keepOnly(`production-categories-desktop-${field}`, value);
      expect(card).toHaveTextContent("Totals201,800 kg$2,400");
      expect(within(card).queryByTestId("section-category-wipers-&-garbage")).toBeNull();
    }
    await page.user.click(within(card).getByRole("button", { name: /^Summer/ }));
    await keepOnly("production-category-products-desktop-article", "SUM-A");
    expect(within(card).getByTestId("row-product-SUM-A")).toBeInTheDocument();
    expect(within(card).getByTestId("production-category-products-filtered")).toBeInTheDocument();
  });

  it("lists the period's mix batches with weight and cost totals", async () => {
    const page = openOverview({ api: (api) => api.get("/api/factory/mix-batches/:id", respond(500, {})) });
    await screen.findByTestId("text-production-value");
    const card = await expand(page, "card-mix-breakdown", "Mix Batches");
    expect(
      within(within(card).getByTestId("row-batch-21"))
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["MB-2026-021", "Morning blend", "2026-12-01", "2,000 kg", "0.9000", "$1,800"]);
    expect(
      within(within(card).getByTestId("row-batch-22"))
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["MB-2026-022", "—", "2026-12-01", "1,000 kg", "0.8000", "$800"]);
    expect(card).toHaveTextContent("Totals3,000 kg$2,600");
    within(card).getByTestId("row-batch-22").focus();
    await page.user.keyboard("{Enter}");
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/mix-batches/22")).toHaveLength(1));
    expect(await screen.findByText("Unable to load this mix batch's details. Please try again.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("hides the cost columns when costs are hidden", async () => {
    const page = openOverview({ report: { ...REPORT, costsHidden: true } });
    await screen.findByTestId("text-weight-total");
    const mix = await expand(page, "card-mix-breakdown", "Mix Batches");
    expect(within(mix).queryByRole("columnheader", { name: "Total Cost" })).toBeNull();
    const cats = await expand(page, "card-category-breakdown", "Production by Category");
    expect(within(cats).getByTestId("section-category-summer")).toHaveTextContent("Summer1 products201,800 kg");
    expect(within(cats).getByTestId("section-category-summer")).not.toHaveTextContent("$");
  });
});

describe("Production overview export", () => {
  it("exports the products and mix batches as shown", async () => {
    const page = openOverview({
      api: (api) =>
        api.get("/api/excel-export/appearance", {
          appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
          companyName: "Test Co",
        }),
    });
    await screen.findByTestId("text-production-value");
    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(mocks.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = mocks.downloadBlob.mock.calls[0] as [Blob, string];
    expect(name).toMatch(/^production-overview_.*\.xlsx$/);
    const book = await readFromBuffer(await blob.arrayBuffer());
    const rows = (sheetName: string) => {
      const out: unknown[][] = [];
      defined(book.getWorksheet(sheetName), "book.getWorksheet(sheetName)").eachRow((row) =>
        out.push((row.values as unknown[]).slice(1))
      );
      return out;
    };
    const products = rows("Products");
    const header = products.findIndex((row) => row[0] === "Category");
    expect(products.slice(header, header + 4)).toEqual([
      ["Category", "Article Code", "Product", "Qty", "Weight (kg)", "Selling / Bale", "Value"],
      ["Summer", "SUM-A", "Summer Mix A", 20, 1800, 120, 2400],
      ["Winter", "WIN-B", "Winter Coats", 10, 900, 150, 1500],
      ["Wipers & Garbage", "WIP-1", "Cotton Wipers", 3, 150, 100, 300],
    ]);
    const batches = rows("Mix Batches");
    const batchHeader = batches.findIndex((row) => row[0] === "Batch Code");
    expect(batches.slice(batchHeader, batchHeader + 3)).toEqual([
      ["Batch Code", "Name", "Date", "Weight (kg)", "Cost / kg", "Total Cost"],
      ["MB-2026-021", "Morning blend", "2026-12-01", 2000, 0.9, 1800],
      ["MB-2026-022", "—", "2026-12-01", 1000, 0.8, 800],
    ]);
  });
});

describe("Overview access", () => {
  it("offers a retry when Factory access cannot be loaded", async () => {
    openOverview({ api: (api) => api.get("/api/factory/my-access", respond(500, {})) });
    expect(await screen.findByText("Factory access could not be loaded", {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("drops tabs hidden for a restricted user and falls back to the first visible one", async () => {
    openOverview({
      role: "Normal User",
      route: "/factory/overview?section=production",
      factoryAccess: {
        companyId: 1,
        companyName: "Test Co",
        hasFactoryAccess: true,
        fullAccess: true,
        pageKeys: [],
        hiddenCostFields: [
          "hide_tab_overview_production",
          "hide_tab_overview_otw_tracking",
          "hide_tab_overview_shipping",
          "hide_tab_overview_sheets",
        ],
      },
    });
    const tabs = await screen.findByTestId("tabs-production-analytics");
    expect(within(tabs).queryByTestId("tab-production")).toBeNull();
    expect(within(tabs).queryByTestId("tab-otw-tracking")).toBeNull();
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent?.trim())
    ).toEqual(["Monthly Production", "Sheets & Sacks"]);
  });
});
