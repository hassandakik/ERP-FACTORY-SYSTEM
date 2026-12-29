/**
 * Retail inventory workspace: what the list shows (stock units, inventory value,
 * per-card quantities, stock status, locations) and its loading, empty, error
 * and non-retail states.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RetailInventory from "@/pages/retail/RetailInventory";
import { queryClient } from "@/lib/queryClient";
import { sessionKeys } from "@/lib/queryKeys";
import { respond } from "../fakeApi";
import { renderPage } from "../pageHarness";
import { catalogPage, findCard, JACKET, openInventory, TEE, ZARA } from "./retail-inventory-fixtures";

describe("Retail inventory list", () => {
  it("sends Product column rules to the server before paging and clears hidden selections", async () => {
    const page = openInventory({
      // Registered after the default products-page fake, so this one answers.
      api: (fake) =>
        fake.get("/api/retail/products-page", ({ query }) => {
          if (query.get("headerField")) return { values: ["Other / No Brand", "Zara"], nextOffset: null };
          return query.get("headerFilters")
            ? catalogPage([JACKET], { total: 61, totalPages: 2 })
            : catalogPage([JACKET, TEE]);
        }),
    });
    await findCard("Linen Jacket");
    await page.user.click(screen.getByLabelText("Select variants of Cotton Tee"));
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    await page.user.click(screen.getByText("Product inventory column filters"));
    for (const field of ["product", "variants", "units", "location"]) {
      expect(screen.getByTestId(`retail-catalog-mobile-${field}`)).toBeInTheDocument();
    }
    await page.user.click(screen.getByTestId("retail-catalog-mobile-product"));
    const picker = await screen.findByRole("dialog", { name: "Product column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: ZARA.name }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/retail/products-page").at(-1)?.query.get("headerFilters")).toContain(
        '"product"'
      )
    );
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    expect(await findCard("Linen Jacket")).toBeTruthy();
    expect(screen.queryByTitle("Cotton Tee")).toBeNull();
    expect(screen.getByRole("button", { name: "Load more" })).toBeTruthy();
    expect(screen.getByText("Bulk actions · 0 selected")).toBeTruthy();
  });

  it("shows the company stock units and cost value, per location and per product card", async () => {
    openInventory();
    const overview = screen.getByRole("region", { name: "Company inventory overview" });
    expect(await within(overview).findByText("18")).toBeTruthy();
    expect(within(overview).getAllByText("$1,234.50")).toHaveLength(2);
    expect(within(overview).getByRole("button", { name: /Main Store\s*MAIN\s*4 units\s*\$40\.00/ })).toBeTruthy();
    expect(within(overview).getByRole("button", { name: /City Mall\s*MALL\s*14 units\s*\$1,194\.50/ })).toBeTruthy();

    // Default "in stock" filter: the out-of-stock Red M is not counted.
    const jacket = await findCard("Linen Jacket");
    expect(jacket.getByText("6 units")).toBeTruthy();
    expect(jacket.getByText("2 variants")).toBeTruthy();
    expect(jacket.getByText("Low stock")).toBeTruthy();
    expect(jacket.getByText("City Mall · Main Store")).toBeTruthy();
    expect(jacket.getByRole("button", { name: "Zara" })).toBeTruthy();

    const tee = await findCard("Cotton Tee");
    expect(tee.getByText("12 units")).toBeTruthy();
    expect(tee.getByText("1 variants")).toBeTruthy();
    expect(tee.getByText("In stock")).toBeTruthy();
    expect(tee.getByText("City Mall")).toBeTruthy();
    expect(screen.getByText("2 products found")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("totals only the chosen location's stock once a location card is picked", async () => {
    const page = openInventory();
    await findCard("Linen Jacket");
    await page.user.click(screen.getByRole("button", { name: /Main Store\s*MAIN/ }));
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/retail/products-page").at(-1)?.query.get("locationId")).toBe("1")
    );
    const jacket = await findCard("Linen Jacket");
    await waitFor(() => expect(jacket.getByText("4 units")).toBeTruthy());
    expect(jacket.getByText("Main Store")).toBeTruthy();
    // Cotton Tee has no stock row at Main Store, so none of its variants match.
    const tee = await findCard("Cotton Tee");
    expect(tee.getByText("0 units")).toBeTruthy();
    expect(tee.getByText("Out of stock")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Main Store\s*MAIN/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows archived and out-of-stock badges and a range of selling prices for read-only users", async () => {
    const archived = { ...JACKET, id: 13, name: "Old Coat", active: false };
    openInventory({
      role: "View Only",
      products: [archived, TEE, { ...JACKET, id: 14, name: "Sold Out", variants: [JACKET.variants[2]] }],
    });
    const old = await findCard("Old Coat");
    // Archived products' variants are hidden unless archived items are shown.
    expect(old.getByText("Archived")).toBeTruthy();
    expect(old.getByText("—")).toBeTruthy();
    const soldOut = await findCard("Sold Out");
    expect(soldOut.getByText("Out of stock")).toBeTruthy();
    const tee = await findCard("Cotton Tee");
    expect(tee.getByText("$9.50")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /Selling price for/ })).toBeNull();
  });

  it("shows a loading placeholder, then an empty-result message", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    openInventory({
      api: (api) =>
        api.get("/api/retail/products-page", async () => {
          await gate;
          return catalogPage([]);
        }),
    });
    expect(await screen.findByText("Loading products")).toBeTruthy();
    release();
    expect(await screen.findByText("No matching products")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    expect(screen.getByText("0 products found")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Select loaded products" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("reports a failed product and summary load, and Retry fetches them again", async () => {
    let fail = true;
    const page = openInventory({
      api: (api) => {
        api.get("/api/retail/products-page", () =>
          fail ? respond(500, { message: "catalog down" }) : catalogPage([TEE])
        );
        api.get("/api/retail/catalog-facets", ({ query }) =>
          query.get("overview") === "1" && fail
            ? respond(500, { message: "down" })
            : { colors: [], sizes: [], categories: [], brandKeys: [], hasUncategorized: false }
        );
      },
    });
    const alert = await screen.findByText(/Could not load products/);
    expect(screen.getByText("Unavailable")).toBeTruthy();
    expect(await screen.findByText("Inventory summary unavailable.")).toBeTruthy();
    const before = page.api.callsTo("GET", "/api/retail/products-page").length;
    fail = false;
    await page.user.click(
      within(alert.closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Try again" })
    );
    expect(await findCard("Cotton Tee")).toBeTruthy();
    expect(page.api.callsTo("GET", "/api/retail/products-page").length).toBeGreaterThan(before);
    await waitFor(() => expect(screen.queryByText("Inventory summary unavailable.")).toBeNull());
  });

  it("carries the selected location and sack into the exact stock view without extra header actions", async () => {
    const stockUrl = "/api/retail/sack-location-inventory";
    const optionsUrl = stockUrl + "/options";
    const page = openInventory({
      role: "Owner",
      api: (api) => {
        api.get(stockUrl, {
          rows: [],
          total: 0,
          nextOffset: null,
          facets: { category: [], brand: [], size: [], color: [] },
          summary: {
            receivingQuantity: 0,
            availableQuantity: 0,
            inTransitQuantity: 0,
            soldQuantity: 0,
            discardedQuantity: 0,
            remainingQuantity: 0,
            remainingValue: "0.00",
            receivingValue: "0.00",
            availableValue: "0.00",
            soldValue: "0.00",
            discardedValue: "0.00",
            inTransitValue: "0.00",
          },
        });
        api.get(optionsUrl, { rows: [], nextOffset: null });
        api.get("/api/suppliers", []);
      },
    });
    await findCard("Linen Jacket");
    for (const label of ["Refresh", "Location Inventory by Sack", "Supplier Stock Import", "Sack Profitability"]) {
      expect(screen.queryByRole("button", { name: label })).toBeNull();
      expect(screen.queryByRole("link", { name: label })).toBeNull();
    }
    for (const label of ["Sack Management", "Add Product", "Sacks / Receipt History"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    await page.user.click(await screen.findByRole("button", { name: /Main Store\s*MAIN/ }));
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    await page.user.type(screen.getByLabelText("Filter by sack reference"), "SACK-9");
    await page.user.click(screen.getByRole("button", { name: "Apply" }));
    await page.user.click(await screen.findByRole("button", { name: "Open exact sack stock" }));
    expect(await screen.findByText("Remaining pieces")).toBeInTheDocument();
    const filters = page.api.callsTo("GET", stockUrl).at(-1)?.query;
    expect(filters?.get("sackReference")).toBe("SACK-9");
    expect(filters?.get("locationId")).toBe("1");
    await page.user.click(screen.getByRole("button", { name: "All product inventory" }));
    expect(await screen.findByRole("region", { name: "Company inventory overview" })).toBeInTheDocument();
  });

  it("saves the filters under the signed-in user, and saves nothing while the user is unknown", async () => {
    const savedKeys = () => Object.keys(localStorage).filter((key) => key.startsWith("retail.catalog.v1."));
    const chooseColor = async (page: ReturnType<typeof openInventory>) => {
      await findCard("Linen Jacket");
      await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
      await page.user.selectOptions(await screen.findByLabelText("Color"), "Red");
      await waitFor(() =>
        expect(page.api.callsTo("GET", "/api/retail/products-page").at(-1)?.query.get("color")).toBe("Red")
      );
    };
    savedKeys().forEach((key) => localStorage.removeItem(key));
    const unknown = openInventory({ user: { id: "" } });
    await chooseColor(unknown);
    expect(savedKeys()).toEqual([]);
    unknown.unmount();

    const known = openInventory({ user: { id: "user-7" } });
    await chooseColor(known);
    expect(savedKeys()).toEqual(["retail.catalog.v1.user-7.1"]);
    savedKeys().forEach((key) => localStorage.removeItem(key));
  });

  it("refuses to show the workspace for a non-retail company", () => {
    const other = renderPage(<RetailInventory />, { company: { companyType: "erp" } });
    expect(
      screen.getByText("Retail inventory is only available when a Retail / Variant Inventory company is selected.")
    ).toBeTruthy();
    expect(other.api.callsTo("GET", "/api/retail/products-page")).toEqual([]);
  });

  it("remembers the filters for a signed-in user, and for nobody while the user is not known yet", async () => {
    const saved = () => Object.keys(localStorage).filter((key) => key.startsWith("retail.catalog.v1."));
    const sortByBrand = async (page: ReturnType<typeof openInventory>) => {
      await findCard("Linen Jacket");
      await page.user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "brand");
      await waitFor(() =>
        expect(page.api.callsTo("GET", "/api/retail/products-page").at(-1)?.query.get("sort")).toBe("brand")
      );
    };
    localStorage.clear();
    const unknown = openInventory({
      api: () => queryClient.removeQueries({ queryKey: sessionKeys.authenticatedUser() }),
    });
    await sortByBrand(unknown);
    expect(saved()).toEqual([]);
    unknown.unmount();

    const known = openInventory();
    await sortByBrand(known);
    expect(saved()).toEqual([`retail.catalog.v1.${known.session.user.id}.${known.session.company.id}`]);
  });
});
