/**
 * Stock On The Way: items from containers in transit grouped by name, the
 * container count, quantity and value totals, filters, expanding an item into
 * its containers, Supplier Partner containers, and the load states.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { emulateViewport } from "../viewport";
import { CONTAINERS_URL, OTW_ITEMS_URL, SP_CONTAINERS_URL, openStockOtw } from "./stockOtwPage";

describe("Stock on the way", () => {
  it("totals the containers in transit and groups their items", async () => {
    const page = openStockOtw();
    // Two of the three containers are OTW: 5,000 + 2,500.
    expect(await screen.findByTestId("text-containers-count")).toHaveTextContent("2");
    expect(screen.getByTestId("text-total-items")).toHaveTextContent("2");
    expect(screen.getByTestId("text-total-quantity")).toHaveTextContent("170");
    expect(screen.getAllByTestId("text-summary-value")[0]).toHaveTextContent("$ 7,500");

    const cotton = screen.getAllByTestId("row-item-0")[0];
    expect(cotton).toHaveTextContent("Cotton Bale");
    expect(cotton).toHaveTextContent("2 containers");
    expect(cotton).toHaveTextContent("150");
    expect(cotton).toHaveTextContent("$ 1,600");
    expect(cotton).toHaveTextContent("Acme +1");
    expect(screen.getByText("Total (2 items)", { selector: "td" })).toBeInTheDocument();
    expect(screen.getByTestId("text-summary-quantity")).toHaveTextContent("170");
    expect(page.api.callsTo("GET", CONTAINERS_URL)[0].query.get("profile")).toBe("otw-summary");
    expect(page.api.callsTo("GET", SP_CONTAINERS_URL)).toEqual([]);
    expect(page.writes()).toEqual([]);
  });

  it("expands an item into its containers and collapses it again", async () => {
    const page = openStockOtw();
    const expand = await screen.findByRole("button", { name: "Expand containers for Cotton Bale" });
    await page.user.click(expand);
    const first = screen.getAllByTestId("row-container-0-0");
    for (const row of first) {
      expect(row).toHaveTextContent("MSKU1100Acme$ 10$ 1,000");
    }
    for (const row of screen.getAllByTestId("row-container-0-1")) {
      expect(row).toHaveTextContent("MSKU250Bolt$ 12$ 600");
    }

    await page.user.click(screen.getByRole("button", { name: "Collapse containers for Cotton Bale" }));
    expect(screen.queryByTestId("row-container-0-0")).toBeNull();
    screen.getAllByTestId("row-item-1")[0].focus();
    await page.user.keyboard("{Enter}");
    expect(screen.getAllByTestId("row-container-1-0")[0]).toHaveTextContent("MSKU220Bolt$ 20$ 400");
  });

  it("shares expanded container rules between the desktop and phone copies without changing the original totals", async () => {
    const page = openStockOtw();
    await page.user.click(await screen.findByRole("button", { name: "Expand containers for Cotton Bale" }));
    const triggers = await screen.findAllByTestId("stock-otw-container-desktop-container");
    expect(triggers).toHaveLength(2);
    await page.user.click(triggers[0]);
    const menu = await screen.findByRole("dialog", { name: "Container column filter" });
    await page.user.click(within(menu).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(menu).getByRole("checkbox", { name: "MSKU2" }));
    await page.user.click(within(menu).getByRole("button", { name: "Apply" }));
    expect(screen.queryAllByTestId("row-container-0-0")).toHaveLength(0);
    expect(screen.getAllByTestId("row-container-0-1")).toHaveLength(2);
    expect(screen.getByTestId("text-summary-quantity")).toHaveTextContent("170");
    const clears = screen.getAllByRole("button", { name: "Clear all column filters" });
    await page.user.click(clears[clears.length - 1]);
    expect(screen.getAllByTestId("row-container-0-0")).toHaveLength(2);
  });

  it("searches and shows the filtered value instead of the container total", async () => {
    const page = openStockOtw();
    await page.user.type(await screen.findByTestId("input-search"), "denim");
    await waitFor(() => expect(screen.getByText("Total (1 items)", { selector: "td" })).toBeInTheDocument());
    expect(screen.getByTestId("text-summary-quantity")).toHaveTextContent("20");
    expect(screen.getAllByTestId("text-summary-value")[1]).toHaveTextContent("$ 400");

    await page.user.clear(screen.getByTestId("input-search"));
    await page.user.type(screen.getByTestId("input-search"), "zzz");
    expect(await screen.findByText("No items match your search criteria")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-clear-filters"));
    expect(await screen.findByText("Total (2 items)", { selector: "td" })).toBeInTheDocument();
  });

  it("filters by grade, category and supplier", async () => {
    const page = openStockOtw();
    await page.user.click(await screen.findByRole("combobox"));
    await page.user.click(await screen.findByRole("option", { name: "B" }));
    await waitFor(() => expect(screen.getByText("Total (1 items)", { selector: "td" })).toBeInTheDocument());
    expect(screen.getAllByTestId("row-item-0")[0]).toHaveTextContent("Denim Roll");
    await page.user.click(screen.getByTestId("button-clear-filters"));

    await page.user.click(screen.getByTestId("select-category-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Fabric" }));
    expect(screen.getByTestId("select-category-filter")).toHaveTextContent("Fabric");
    await page.user.click(screen.getByRole("menuitem", { name: "Denim" }));
    expect(screen.getByTestId("select-category-filter")).toHaveTextContent("2 Categories");
    await page.user.click(screen.getByRole("menuitem", { name: "Fabric" }));
    await page.user.click(screen.getByRole("menuitem", { name: "Clear categories" }));
    await page.user.keyboard("{Escape}");
    expect(screen.getByTestId("select-category-filter")).toHaveTextContent("All Categories");

    await page.user.click(screen.getByTestId("select-supplier-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Acme" }));
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByText("Total (1 items)", { selector: "td" })).toBeInTheDocument());
    expect(screen.getAllByTestId("row-item-0")[0]).toHaveTextContent("Cotton Bale");
    await page.user.click(screen.getByTestId("select-supplier-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Bolt" }));
    expect(screen.getByTestId("select-supplier-filter")).toHaveTextContent("2 Suppliers");
    await page.user.click(screen.getByRole("menuitem", { name: "Clear suppliers" }));
    await page.user.keyboard("{Escape}");
    expect(screen.getByTestId("select-supplier-filter")).toHaveTextContent("All Suppliers");
  });

  it("adds open Supplier Partner containers not already in transit as ERP containers", async () => {
    const page = openStockOtw({ company: { companyType: "supplier_partner" } });
    expect(await screen.findByTestId("text-containers-count")).toHaveTextContent("3");
    // 5,000 + 2,500 + 45 from SP-1.
    expect(screen.getAllByTestId("text-summary-value")[0]).toHaveTextContent("$ 7,545");
    const wool = screen.getAllByTestId("row-item-2")[0];
    expect(wool).toHaveTextContent("Wool Pack");
    // 10 × (5 less 10%) = 45.
    expect(wool).toHaveTextContent("$ 45");
    expect(wool).toHaveTextContent("Sun Mills");
    expect(page.api.callsTo("GET", SP_CONTAINERS_URL)).toHaveLength(1);
  });

  it("says when nothing is on the way", async () => {
    openStockOtw({
      api: (api) => {
        api.get(CONTAINERS_URL, []);
        api.get(OTW_ITEMS_URL, { c: [], i: [] });
      },
    });
    expect(await screen.findByText("No stock on the way")).toBeInTheDocument();
    expect(screen.queryByTestId("text-containers-count")).toBeNull();
    expect(screen.getByTestId("button-export-excel")).toBeDisabled();
  });

  it("names the sources that failed and retries only those", async () => {
    const page = openStockOtw({
      api: (api) => api.get(OTW_ITEMS_URL, respond(500, { message: "down" })),
    });
    const error = await screen.findByText("Could not load all stock on the way");
    expect(error.parentElement).toHaveTextContent("Failed to load stock items.");
    expect(screen.queryByText("No stock on the way")).toBeNull();

    page.api.get(OTW_ITEMS_URL, { c: [], i: [] });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No stock on the way")).toBeInTheDocument();
    expect(page.api.callsTo("GET", OTW_ITEMS_URL)).toHaveLength(2);
    expect(page.api.callsTo("GET", CONTAINERS_URL)).toHaveLength(1);
  });

  it("reports failed Supplier Partner and container loads", async () => {
    openStockOtw({
      company: { companyType: "supplier_partner" },
      api: (api) => {
        api.get(CONTAINERS_URL, respond(500, { message: "down" }));
        api.get(SP_CONTAINERS_URL, respond(500, { message: "down" }));
      },
    });
    const error = await screen.findByText("Could not load all stock on the way");
    await waitFor(() =>
      expect(error.parentElement).toHaveTextContent(
        "Failed to load containers. Failed to load Supplier Partner containers."
      )
    );
  });

  it("rejects malformed combined-inventory previews without losing navigation", async () => {
    const page = openStockOtw({ api: (api) => api.get("/api/inventory", { total: 1 }) });
    await page.user.click(await screen.findByRole("button", { name: "Combined" }));
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    expect(screen.queryByText("Load all inventory for filters")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Stock OTW" }));
    expect(await screen.findByRole("heading", { name: "Stock On The Way" })).toBeInTheDocument();
  });

  it("switches to the combined inventory and back", async () => {
    const page = openStockOtw({
      api: (api) =>
        api.get("/api/inventory", {
          data: [],
          total: 0,
          page: 1,
          pageSize: 100,
          totalPages: 0,
        }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Combined" }));
    const back = await screen.findByRole("button", { name: "Stock OTW" });
    await page.user.click(back);
    expect(await screen.findByRole("heading", { name: "Stock On The Way" })).toBeInTheDocument();
    expect(
      within(
        defined(
          screen.getByRole("heading", { name: "Stock On The Way" }).parentElement,
          "...: 'Stock On The Way' }).parentElement"
        )
      ).getByText(/in transit/)
    ).toBeInTheDocument();
  });
});

it("qualifies grouped OTW supplier and cost facets with the resolved grant", async () => {
  const page = openStockOtw();
  await screen.findByTestId("stock-otw-desktop-cost");
  expect(screen.queryByTestId("stock-otw-filters-toggle")).toBeNull();
  expect(screen.queryByTestId("stock-otw-filters")).toBeNull();
  for (const [id, label, value] of [
    ["item", "Item Name", "Denim Roll"],
    ["grade", "Grade", "B"],
    ["category", "Category", "Denim"],
    ["qty", "Quantity", "20"],
    ["containers", "Containers", "1"],
    ["supplier", "Supplier", "Bolt"],
    ["cost", "Total Cost", "400"],
  ]) {
    const trigger = screen.getByTestId("stock-otw-desktop-" + id);
    expect(trigger.closest("th")).not.toBeNull();
    await page.user.click(trigger);
    const menu = await screen.findByRole("dialog", { name: label + " column filter" });
    await page.user.click(within(menu).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(menu).findByRole("checkbox", { name: value }));
    await page.user.click(within(menu).getByRole("button", { name: "Apply" }));
    expect(screen.queryByText("Cotton Bale")).toBeNull();
    expect(screen.getAllByTestId("row-item-0")[0]).toHaveTextContent("Denim Roll");
    expect(screen.getByTestId("text-summary-quantity")).toHaveTextContent("20");
    await page.user.click(within(screen.getByTestId("stock-otw-filtered")).getByRole("button"));
    await screen.findAllByText("Cotton Bale");
  }
  expect(page.writes()).toEqual([]);
}, 60000);

it("keeps a single mobile filter strip on landscape phones", async () => {
  emulateViewport(852, 393);
  const page = openStockOtw();
  await screen.findByTestId("stock-otw-mobile-item");
  expect(screen.queryByTestId("stock-otw-desktop-item")).toBeNull();
  expect(screen.getAllByTestId("stock-otw-filters")).toHaveLength(1);
  await page.user.click(screen.getByTestId("stock-otw-mobile-qty"));
  const menu = await screen.findByRole("dialog", { name: "Quantity column filter" });
  await page.user.click(within(menu).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(menu).getByRole("checkbox", { name: "20" }));
  await page.user.click(within(menu).getByRole("button", { name: "Apply" }));
  expect(screen.queryByText("Cotton Bale")).toBeNull();
  expect(screen.getByTestId("text-summary-quantity")).toHaveTextContent("20");
});
