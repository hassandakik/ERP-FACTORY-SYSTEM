/**
 * Location Inventory → one location's products: on-ground counts (loading bales
 * excluded), KG and values, the KPI totals, the search / category / sort /
 * zero-stock filters, the column choice, exports and the location list states.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { INV_URL, INVENTORY, openLocations, openMain, productRow } from "./locationFixtures";

const downloadFromUrl = vi.hoisted(() => vi.fn<(url: string, options: { fileName: string }) => Promise<string>>());
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl,
}));

afterEach(() => {
  downloadFromUrl.mockReset();
  vi.restoreAllMocks();
});

function regularRows(): string[] {
  const body = defined(
    screen.getByTestId("location-inventory-regular-scroll").querySelector("tbody"),
    "...gular-scroll').querySelector('tbody')"
  );
  return Array.from(body.querySelectorAll("tr")).map((row) => row.querySelector("td")?.textContent ?? "");
}

describe("Location inventory products", () => {
  it("shows the bales on the ground with weights, values and totals", async () => {
    await openMain();
    // 10 bales less 2 already on a loading.
    expect(productRow(7)).toEqual(["ShirtsSH-1", "Tops", "8", "45", "$ 12", "$ 96", "450", ""]);
    expect(productRow(8)).toEqual(["PantsPT-1", "Bottoms", "4", "50", "$ 15", "$ 60", "200", ""]);
    expect(productRow("sp-30")).toEqual([
      "Cotton WipersWP-1",
      "Wipers",
      "3",
      "50.17",
      "$ 4.50",
      "$ 13.50",
      "150.50",
      "",
    ]);
    const feet = Array.from(document.querySelectorAll("tfoot")).map((foot) => foot.textContent);
    expect(feet).toEqual(["Total (2 products)12$ 156650", "Total (1 products)3$ 13.50150.50"]);
    expect(screen.getByTestId("stat-total-bales")).toHaveTextContent(
      "Total Bales15Regular Bales12Wipers & Garbage Bales3"
    );
    expect(screen.getByTestId("stat-total-kg")).toHaveTextContent(
      "Total KG800.50Regular KG650Wipers & Garbage KG150.50"
    );
    expect(screen.queryByText("production price basis")).toBeNull();
    expect(screen.getByText("at current selling price").parentElement).toHaveTextContent("Sell Value$ 169.50");
    expect(screen.getByText("Showing 3 of 3 products")).toBeInTheDocument();
  });

  it("filters by search and category and says when nothing matches", async () => {
    const page = await openMain();
    await page.user.type(screen.getByTestId("input-search-products"), "pt-1");
    expect(regularRows()).toEqual(["PantsPT-1"]);
    expect(screen.queryByTestId("row-product-sp-30")).not.toBeInTheDocument();
    await page.user.clear(screen.getByTestId("input-search-products"));

    await page.user.click(screen.getByTestId("button-category-filter"));
    await page.user.type(await screen.findByLabelText("Search categories"), "zz");
    expect(screen.getByText("No matching categories")).toBeInTheDocument();
    await page.user.clear(screen.getByLabelText("Search categories"));
    await page.user.click(screen.getByTestId("badge-category-Tops"));
    await page.user.click(screen.getByTestId("badge-category-Wipers"));
    expect(screen.getByTestId("button-category-filter")).toHaveTextContent("2 categories");
    await page.user.click(screen.getByTestId("badge-category-Wipers"));
    await page.user.keyboard("{Escape}");
    expect(screen.getByTestId("button-category-filter")).toHaveTextContent("Tops");
    expect(regularRows()).toEqual(["ShirtsSH-1"]);

    await page.user.type(screen.getByTestId("input-search-products"), "pants");
    expect(regularRows()[0]).toBe("No products found matching your filters");
    expect(page.writes()).toEqual([]);
  });

  it("sorts by bales either way and shows catalog products with no stock", async () => {
    const page = await openMain();
    await page.user.click(screen.getByTestId("badge-sort-bales"));
    expect(regularRows()).toEqual(["PantsPT-1", "ShirtsSH-1"]);
    await page.user.click(screen.getByTestId("button-sort-dir"));
    expect(regularRows()).toEqual(["ShirtsSH-1", "PantsPT-1"]);

    await page.user.click(screen.getByTestId("button-show-zero-stock"));
    expect(await screen.findByTestId("row-product-9")).toBeInTheDocument();
    expect(productRow(9)).toEqual(["JacketsJK-1", "Tops", "0", "0", "$ 20", "$ 0", "0", ""]);
    await page.user.click(screen.getByTestId("button-show-zero-stock"));
    expect(screen.queryByTestId("row-product-9")).not.toBeInTheDocument();
  });

  it("marks an inactive product and one with no category or selling price", async () => {
    const rags = {
      productId: 40,
      productName: "Mixed Rags",
      articleCode: "MR-1",
      categoryId: null,
      category: null,
      isInactive: true,
      baleCount: 2,
      loadingCount: 0,
      totalWeight: 80,
      totalCost: 4,
      productionPrice: 2,
      sellingPrice: null,
    };
    await openMain({ api: (api) => api.get(INV_URL, [...INVENTORY, rags]) });
    expect(productRow(40)).toEqual(["Mixed RagsInactiveMR-1", "Uncategorized", "2", "40", "$ 0", "$ 0", "80", ""]);
  });

  it("filters the zero-stock view once the whole catalog has loaded", async () => {
    const page = await openMain();
    await page.user.click(screen.getByTestId("button-show-zero-stock"));
    await screen.findByTestId("row-product-9");
    await page.user.click(screen.getByTestId("factory-owned-regular-desktop-bales"));
    const filter = await screen.findByRole("dialog", { name: "Bales column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "0" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
    expect(regularRows()).toEqual(["JacketsJK-1"]);
  });

  it("offers no column rules on the zero-stock view when the catalog fails", async () => {
    const page = await openMain({
      api: (api) => api.get("/api/factory/bale-products", respond(500, { message: "catalog down" })),
    });
    expect(screen.getByTestId("factory-owned-regular-desktop-bales")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-show-zero-stock"));
    await waitFor(() => expect(screen.queryByTestId("factory-owned-regular-desktop-bales")).toBeNull());
  });

  it("hides the columns the user turns off", async () => {
    const page = await openMain();
    await page.user.click(screen.getByTestId("button-columns"));
    await page.user.click(await screen.findByTestId("checkbox-col-category"));
    expect(screen.queryByTestId("checkbox-col-cost_price")).toBeNull();
    await page.user.keyboard("{Escape}");
    expect(productRow(8)).toEqual(["PantsPT-1", "4", "50", "$ 15", "$ 60", "200", ""]);
    expect(screen.getByTestId("button-columns")).toHaveTextContent("Columns1");
  });

  it("exports the location to Excel and opens a product's history", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = await openMain();
    await page.user.click(screen.getByTestId("button-export-location-excel"));
    // Exports read the book view, which includes lost bales.
    expect(open).toHaveBeenCalledWith(INV_URL + "/export/excel?view=book&includeCost=0", "_blank");
    await page.user.click(screen.getByTestId("link-product-8"));
    expect(page.path()).toBe("/factory/bale-product-history/8/11");
  });

  it("returns to the location list from a location", async () => {
    const page = await openMain();
    await page.user.click(screen.getByTestId("breadcrumb-locations"));
    expect(await screen.findByTestId("row-location-12")).toBeInTheDocument();
  });
});

describe("Location list", () => {
  it("searches the locations and exports every location", async () => {
    downloadFromUrl.mockResolvedValue("file.xlsx");
    const page = openLocations();
    expect(await screen.findByText("2 locations available")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-search-locations"), "yard");
    expect(screen.queryByTestId("row-location-11")).not.toBeInTheDocument();
    expect(screen.getByText("1 of 2 locations")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-search-locations"), "x");
    expect(screen.getByText("No locations match your search.")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-export-all-locations"));
    await waitFor(() => expect(downloadFromUrl).toHaveBeenCalledTimes(1));
    expect(downloadFromUrl.mock.calls[0][0]).toBe("/api/factory/location-inventory/export/all?view=book&includeCost=0");
    expect(downloadFromUrl.mock.calls[0][1].fileName).toMatch(/location.inventory.all.*\.xlsx$/);
  });

  it("reports a failed export", async () => {
    downloadFromUrl.mockRejectedValue(new Error("Export service down"));
    const page = openLocations();
    await page.user.click(await screen.findByTestId("button-export-all-locations"));
    expect(await screen.findByText("Export service down")).toBeInTheDocument();
    expect(screen.getByText("Export failed")).toBeInTheDocument();
  });

  it("says when there are no locations", async () => {
    openLocations({ api: (api) => api.get("/api/locations", []) });
    expect(await screen.findByText("No locations found.")).toBeInTheDocument();
    expect(screen.getByText("0 locations available")).toBeInTheDocument();
  });

  it("lets a View Only user read stock without rename, remove, reprint or proforma", async () => {
    const page = openLocations({ role: "View Only" });
    const card = await screen.findByTestId("row-location-11");
    expect(within(card).queryByRole("button")).not.toBeInTheDocument();
    await page.user.click(card);
    await screen.findByTestId("row-product-7");
    expect(screen.queryByTestId("button-rename-selected-location")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-toggle-proforma-mode")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("row-product-7")).queryByRole("button", { name: "Remove bales" })).toBeNull();
    expect(within(screen.getByTestId("row-product-7")).queryByRole("button", { name: "Print barcodes" })).toBeNull();
    expect(productRow(7)).toContain("$ 96");
  });
});
