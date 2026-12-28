/**
 * POS price list (client/src/pages/pos/POSPriceList.tsx) through the shared page
 * harness: real queries, real editor, real toasts. Complements
 * tests/ui/pos-price-list-page-behavior.test.tsx, which mocks the UI kit.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { defined } from "@shared/defined";
import POSPriceList from "@/pages/pos/POSPriceList";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { BLUE, MAIN, RED, servePriceList } from "./posPriceListFixtures";

function openPriceList(options: RenderPageOptions & { posUser?: unknown } = {}) {
  const { posUser, ...rest } = options;
  return renderPage(<POSPriceList posUser={posUser} />, {
    ...rest,
    api: (api) => {
      servePriceList(api);
      rest.api?.(api);
    },
  });
}

async function chooseMain(page: ReturnType<typeof openPriceList>) {
  await page.user.click(await screen.findByTestId(`button-location-${MAIN.id}`));
  return screen.findByTestId(`row-price-${BLUE.stockItemId}`);
}

async function keepOnly(page: ReturnType<typeof openPriceList>, testId: string, dialogName: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: dialogName });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(picker).getByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("POS price list page", () => {
  it("asks for a location before loading any prices", async () => {
    const page = openPriceList();
    expect(await screen.findByText("Select a location")).toBeInTheDocument();
    expect(await screen.findByTestId(`button-location-${MAIN.id}`)).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/pos/price-list")).toHaveLength(0);
  });

  it("opens every location's prices from the button on the empty page", async () => {
    const page = openPriceList();
    const prompt = await screen.findByText("Choose a location to see its prices.");
    await page.user.click(
      within(defined(prompt.parentElement, "the prompt")).getByRole("button", { name: "All Locations" })
    );
    expect(await screen.findByTestId(`row-price-${BLUE.stockItemId}`)).toBeInTheDocument();
    expect(screen.queryByText("Select a location")).toBeNull();
  });

  it("shows the location's prices, costs and sales history with the item counts", async () => {
    const page = openPriceList();
    const row = await chooseMain(page);
    expect(page.api.callsTo("GET", "/api/pos/price-list")[0].query.get("locationId")).toBe(String(MAIN.id));
    expect(within(row).getByTestId(`cell-price-${BLUE.stockItemId}`)).toHaveTextContent("$ 20");
    // Landed cost = cost 10 + offloading 2.50.
    expect(within(row).getByTestId(`text-offloading-cost-${BLUE.stockItemId}`)).toHaveTextContent("$ 12.50");
    expect(within(row).getByTestId(`text-highest-sold-${BLUE.stockItemId}`)).toHaveTextContent("$ 24");
    expect(within(row).getByTestId(`text-qty-sold-${BLUE.stockItemId}`)).toHaveTextContent("7");
    expect(screen.getByTestId(`cell-price-${RED.stockItemId}`)).toHaveTextContent("—");
    expect(screen.getByTestId("text-item-count")).toHaveTextContent("Showing 2 of 2 items");
    expect(screen.getByTestId("text-stat-value-unpriced")).toHaveTextContent("1");
  });

  it("filters and sorts the complete price list while cancelling an invisible price draft", async () => {
    const page = openPriceList();
    await chooseMain(page);
    expect(screen.getByTestId("pos-price-list-mobile-item")).toBeInTheDocument();
    await page.user.click(screen.getByTestId(`cell-price-${RED.stockItemId}`));
    expect(screen.getByTestId(`input-price-${RED.stockItemId}`)).toBeInTheDocument();
    await keepOnly(page, "pos-price-list-desktop-item", "Item Name column filter", BLUE.name);
    expect(screen.getByTestId(`row-price-${BLUE.stockItemId}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`row-price-${RED.stockItemId}`)).toBeNull();
    expect(screen.queryByTestId(`input-price-${RED.stockItemId}`)).toBeNull();
    expect(screen.getByText(/Showing 1 of 2 toolbar-matched items/)).toBeInTheDocument();
    expect(screen.getByTestId("text-stat-value-total-items")).toHaveTextContent("2");
    expect(page.writes()).toEqual([]);
  });

  it("says when the location has no items", async () => {
    const page = openPriceList({ api: (api) => api.get("/api/pos/price-list", []) });
    await page.user.click(await screen.findByTestId(`button-location-${MAIN.id}`));
    expect(await screen.findByText("No items found.")).toBeInTheDocument();
  });

  it("reports a price list that fails to load", async () => {
    const page = openPriceList({
      api: (api) => api.get("/api/pos/price-list", respond(500, { message: "Price list offline" })),
    });
    await page.user.click(await screen.findByTestId(`button-location-${MAIN.id}`));
    expect(await screen.findByText("Price list offline")).toBeInTheDocument();
  });

  it("saves an edited price for the selected location", async () => {
    const page = openPriceList({ api: (api) => api.post("/api/stock-items/:id/location-prices", { success: true }) });
    await chooseMain(page);
    await page.user.click(screen.getByTestId(`cell-price-${RED.stockItemId}`));
    const input = await screen.findByTestId(`input-price-${RED.stockItemId}`);
    await page.user.type(input, "29.50");
    await page.user.click(screen.getByTestId(`button-save-price-${RED.stockItemId}`));
    await waitFor(() => expect(page.sent("POST", "/api/stock-items/102/location-prices")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-items/102/location-prices")[0]).toEqual({
      locationId: MAIN.id,
      sellingPrice: "29.50",
    });
    expect(await screen.findByText("Price updated")).toBeInTheDocument();
  });

  it("rejects a negative price without sending it", async () => {
    const page = openPriceList();
    await chooseMain(page);
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}`));
    const input = await screen.findByTestId(`input-price-${BLUE.stockItemId}`);
    await page.user.clear(input);
    await page.user.type(input, "-4");
    await page.user.click(screen.getByTestId(`button-save-price-${BLUE.stockItemId}`));
    expect(await screen.findByText("Invalid price")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("reports a price the server refuses", async () => {
    const page = openPriceList({
      api: (api) => api.post("/api/stock-items/:id/location-prices", respond(403, { message: "Price locked" })),
    });
    await chooseMain(page);
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}`));
    const input = await screen.findByTestId(`input-price-${BLUE.stockItemId}`);
    await page.user.clear(input);
    await page.user.type(input, "21{Enter}");
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    expect(screen.getByText("Price locked")).toBeInTheDocument();
  });

  it("cancels an edit with Escape and keeps the old price", async () => {
    const page = openPriceList();
    await chooseMain(page);
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}`));
    await page.user.type(await screen.findByTestId(`input-price-${BLUE.stockItemId}`), "99{Escape}");
    expect(screen.queryByTestId(`input-price-${BLUE.stockItemId}`)).toBeNull();
    expect(screen.getByTestId(`cell-price-${BLUE.stockItemId}`)).toHaveTextContent("$ 20");
    expect(page.writes()).toEqual([]);
  });

  it("lets a View Only role read prices and costs but not edit them", async () => {
    const page = openPriceList({ role: "View Only" });
    await chooseMain(page);
    expect(screen.getByTestId(`text-cost-${BLUE.stockItemId}`)).toHaveTextContent("$ 10");
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}`));
    expect(screen.queryByTestId(`input-price-${BLUE.stockItemId}`)).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("hides cost columns and other locations from a POS cashier", async () => {
    const page = openPriceList({ role: "POS", posUser: { role: "POS", posViewOnly: false } });
    expect(await screen.findByTestId(`row-price-${BLUE.stockItemId}`)).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/my-locations")).toHaveLength(1);
    expect(page.api.callsTo("GET", "/api/locations")).toHaveLength(0);
    expect(screen.queryByTestId(`text-cost-${BLUE.stockItemId}`)).toBeNull();
    expect(screen.queryByTestId("button-location-all")).toBeNull();
  });
});

describe("POS price list editor focus", () => {
  it("saves once when the Save button is pressed, not again on blur", async () => {
    const page = openPriceList({ api: (api) => api.post("/api/stock-items/:id/location-prices", { success: true }) });
    await chooseMain(page);
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}`));
    const input = await screen.findByTestId(`input-price-${BLUE.stockItemId}`);
    await page.user.clear(input);
    await page.user.type(input, "26");
    await page.user.click(screen.getByRole("button", { name: "Save price" }));
    await screen.findByText("Price updated");
    expect(page.sent("POST", "/api/stock-items/101/location-prices")).toEqual([
      { locationId: MAIN.id, sellingPrice: "26" },
    ]);
  });

  it("does not save when Cancel is pressed", async () => {
    const page = openPriceList();
    await chooseMain(page);
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}`));
    await page.user.type(await screen.findByTestId(`input-price-${BLUE.stockItemId}`), "5");
    await page.user.click(screen.getByRole("button", { name: "Cancel price edit" }));
    expect(screen.queryByTestId(`input-price-${BLUE.stockItemId}`)).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("does not save a negative price when the field loses focus", async () => {
    const page = openPriceList();
    await chooseMain(page);
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}`));
    const input = await screen.findByTestId(`input-price-${BLUE.stockItemId}`);
    await page.user.clear(input);
    await page.user.type(input, "-3");
    await page.user.click(screen.getByTestId("input-price-search"));
    expect(await screen.findByText("Invalid price")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
