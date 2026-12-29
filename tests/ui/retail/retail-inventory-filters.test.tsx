/**
 * Retail inventory filters: each control narrows the server query with the
 * exact parameters, the dropdown choices come from the location-scoped facets,
 * stale choices are dropped when the facets change, and Clear all resets.
 */
import { defined } from "@shared/defined";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RenderedPage } from "../pageHarness";
import {
  catalogPage,
  FACETS,
  findCard,
  JACKET,
  lastCatalogQuery,
  openInventory,
  TEE,
} from "./retail-inventory-fixtures";

const BASE = { page: "1", pageSize: "60", stockStatus: "in", sort: "newest" };

function optionLabels(label: string): string[] {
  return Array.from((screen.getByLabelText(label) as HTMLSelectElement).options).map((option) => option.text);
}

async function expectQuery(page: RenderedPage, expected: Record<string, string>) {
  await waitFor(() => expect(lastCatalogQuery(page)).toEqual({ ...BASE, ...expected }));
}

describe("Retail inventory filters", () => {
  it("opens narrowed by a dashboard link, and Clear all drops it", async () => {
    window.history.replaceState(null, "", "/retail/inventory?stock=low&location=2");
    const page = openInventory();
    await expectQuery(page, { stockStatus: "low", locationId: "2" });
    expect(window.location.search).toBe("");
    await page.user.click(screen.getByRole("button", { name: "Clear all" }));
    await expectQuery(page, {});
  });

  it("opens on out-of-stock products from a link, and on its defaults from a link it cannot read", async () => {
    window.history.replaceState(null, "", "/retail/inventory?stock=out");
    const linked = openInventory();
    await expectQuery(linked, { stockStatus: "out" });
    linked.unmount();
    window.history.replaceState(null, "", "/retail/inventory?stock=sideways&location=abc");
    await expectQuery(openInventory(), {});
  });

  it("offers the facet choices and sends each filter to the catalog query", async () => {
    const page = openInventory();
    await findCard("Linen Jacket");
    expect(lastCatalogQuery(page)).toEqual(BASE);
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    await waitFor(() => expect(optionLabels("Color")).toEqual(["All colors", "Black", "Red", "White"]));
    // Sizes are ordered the shop-floor way.
    expect(optionLabels("Size")).toEqual(["All sizes", "S", "M", "L"]);
    expect(optionLabels("Brand")).toEqual(["All brands", "Other / No Brand", "Zara"]);
    expect(optionLabels("Category")).toEqual(["All categories", "Uncategorized", "Jackets", "Shirts"]);
    expect(optionLabels("Location")).toEqual(["All locations", "Main Store", "City Mall"]);

    await page.user.selectOptions(screen.getByLabelText("Category"), "jackets");
    await expectQuery(page, { category: "jackets" });
    await page.user.selectOptions(screen.getByLabelText("Brand"), "7");
    await expectQuery(page, { category: "jackets", brandId: "7" });
    await page.user.selectOptions(screen.getByLabelText("Color"), "Black");
    await page.user.selectOptions(screen.getByLabelText("Size"), "M");
    await expectQuery(page, { category: "jackets", brandId: "7", color: "Black", size: "M" });
    await page.user.selectOptions(screen.getByLabelText("Photos"), "without");
    await page.user.selectOptions(screen.getByLabelText("Selling price"), "priced");
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    await page.user.selectOptions(screen.getByLabelText("Sort by"), "brand");
    await expectQuery(page, {
      category: "jackets",
      brandId: "7",
      color: "Black",
      size: "M",
      photoStatus: "without",
      priceStatus: "priced",
      sort: "brand",
    });
    // Each active filter appears as a removable chip; the mobile toggle counts them.
    expect(screen.getByRole("button", { name: "Filters (6)" })).toBeTruthy();
    await page.user.click(screen.getByRole("button", { name: "Black" }));
    await expectQuery(page, {
      category: "jackets",
      brandId: "7",
      size: "M",
      photoStatus: "without",
      priceStatus: "priced",
      sort: "brand",
    });

    await page.user.click(screen.getByRole("button", { name: "Clear all" }));
    // Back on the first (cached) query: every control shows its default again.
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    for (const label of ["Category", "Brand", "Color", "Size"]) {
      expect((screen.getByLabelText(label) as HTMLSelectElement).value).toBe("");
    }
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    expect((screen.getByLabelText("Sort by") as HTMLSelectElement).value).toBe("newest");
    expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
  });

  it("debounces the search box into the query and shows it as a chip", async () => {
    const page = openInventory();
    await findCard("Linen Jacket");
    await page.user.type(screen.getByRole("searchbox", { name: "Search retail inventory" }), " linen ");
    await expectQuery(page, { search: "linen" });
    await page.user.click(screen.getByRole("button", { name: "Search: linen" }));
    expect((screen.getByRole("searchbox", { name: "Search retail inventory" }) as HTMLInputElement).value).toBe("");
    expect(screen.queryByRole("button", { name: /^Search:/ })).toBeNull();
  });

  it("includes zero stock and archived items on request and filters by supplier sack", async () => {
    const page = openInventory();
    expect((await findCard("Linen Jacket")).getByText("2 variants")).toBeTruthy();
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    await page.user.click(screen.getByRole("button", { name: "Show zero-stock items" }));
    await expectQuery(page, { stockStatus: "all" });
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    // The out-of-stock Red M now counts as a variant of the card.
    expect((await findCard("Linen Jacket")).getByText("3 variants")).toBeTruthy();
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    await page.user.click(screen.getByRole("checkbox", { name: "Show archived items" }));
    await expectQuery(page, { stockStatus: "all", archived: "include" });
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    await page.user.click(screen.getByRole("button", { name: "Archived included" }));
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    expect(screen.getByRole("checkbox", { name: "Show archived items" }).getAttribute("aria-checked")).toBe("false");

    await page.user.type(screen.getByLabelText("Filter by sack reference"), " SACK-9 ");
    await page.user.click(screen.getByRole("button", { name: "Apply" }));
    await expectQuery(page, { stockStatus: "all", sack: "SACK-9" });
    expect(screen.getByText(/Showing current stock of variants received in matching supplier receipts/)).toBeTruthy();
    const facetCall = page.api.callsTo("GET", "/api/retail/catalog-facets").at(-1);
    expect(Object.fromEntries(defined(facetCall, "facetCall").query.entries())).toEqual({
      scope: "inventory",
      stockStatus: "all",
      archived: "exclude",
      sack: "SACK-9",
    });
  });

  it("drops a chosen colour, size, brand and category that the new facets no longer offer", async () => {
    const page = openInventory({
      api: (api) =>
        api.get("/api/retail/catalog-facets", ({ query }) => {
          if (query.get("overview") === "1") return { colors: [], sizes: [], categories: [] };
          return query.get("stockStatus") === "out"
            ? { colors: ["White"], sizes: ["S"], categories: ["Shirts"], brandKeys: ["none"], hasUncategorized: false }
            : FACETS;
        }),
    });
    await findCard("Linen Jacket");
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    await waitFor(() => expect(optionLabels("Color")).toContain("Black"));
    await page.user.selectOptions(screen.getByLabelText("Color"), "Black");
    await page.user.selectOptions(screen.getByLabelText("Size"), "L");
    await page.user.selectOptions(screen.getByLabelText("Brand"), "7");
    await page.user.selectOptions(screen.getByLabelText("Category"), "__uncategorized__");
    await expectQuery(page, { color: "Black", size: "L", brandId: "7", category: "__uncategorized__" });
    await page.user.selectOptions(screen.getByLabelText("Stock status"), "out");
    await expectQuery(page, { stockStatus: "out" });
    expect(optionLabels("Color")).toEqual(["All colors", "White"]);
  });

  it("adds the next products and starts again when a filter changes", async () => {
    const page = openInventory({
      products: (query) =>
        catalogPage(query.get("page") === "2" ? [TEE] : [JACKET], {
          page: Number(query.get("page")),
          total: 61,
          totalPages: 2,
        }),
    });
    await findCard("Linen Jacket");
    await page.user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await findCard("Cotton Tee")).toBeTruthy();
    expect(await findCard("Linen Jacket")).toBeTruthy();
    expect(lastCatalogQuery(page).page).toBe("2");
    expect(screen.getByText("61 products found")).toBeTruthy();
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    await page.user.selectOptions(screen.getByLabelText("Size"), "S");
    await expectQuery(page, { size: "S" });
    expect(lastCatalogQuery(page).page).toBe("1");
  });

  it("lists products in a table with units, prices and locations", async () => {
    const page = openInventory({ role: "View Only", api: (api) => api.get("/api/retail/products/11", JACKET) });
    await findCard("Linen Jacket");
    await page.user.click(screen.getByRole("button", { name: "Table" }));
    const table = await screen.findByRole("table");
    const rows = Array.from(table.querySelectorAll("tbody tr")).map((row) =>
      Array.from(row.querySelectorAll("td"))
        .slice(2, 6)
        .map((cell) => cell.textContent)
    );
    expect(rows).toEqual([
      ["2", "$40.00 – $45.00", "6", "City Mall · Main Store"],
      ["1", "$9.50", "12", "City Mall"],
    ]);
    await page.user.click(screen.getAllByRole("button", { name: "Details" })[0]);
    expect(page.path()).toBe("/retail/products/11");
    expect(await screen.findByText("Stock by color and size")).toBeTruthy();
  });
});
