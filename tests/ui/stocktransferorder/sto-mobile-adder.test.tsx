/**
 * The phone "Add Item" sheet: pick a stock item, a source location and a
 * quantity; it checks the location's stock like the matrix picker does.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { JEANS, STOCK_ITEMS, WAREHOUSE, YARD } from "./stoFixtures";
import type { RenderedPage } from "../pageHarness";
import { openOrder, orderRows, waitForOrderRows } from "./stoPage";

const BELTS = { id: 31, name: "Belts", code: "BL-1", uom: "box" };

async function openSheet(page: RenderedPage): Promise<HTMLElement> {
  await page.user.click(await screen.findByRole("button", { name: "Add Item" }));
  return screen.findByRole("dialog", { name: "Add Item to Order" });
}

async function fillSheet(page: RenderedPage, sheet: HTMLElement, item: string, source: string, quantity: string) {
  const search = within(sheet).getByPlaceholderText("Search stock items...");
  await page.user.clear(search);
  await page.user.type(search, item);
  await page.user.click(within(sheet).getByRole("button", { name: new RegExp(item, "i") }));
  await page.user.click(within(sheet).getByRole("combobox", { name: "Source Location" }));
  await page.user.click(await screen.findByRole("option", { name: source }));
  const qty = within(sheet).getByTestId("input-mobile-qty");
  await page.user.clear(qty);
  await page.user.type(qty, quantity);
}

async function confirm(page: RenderedPage, sheet: HTMLElement) {
  await page.user.click(within(sheet).getByRole("button", { name: "Add to Order" }));
}

describe("Add Item sheet", () => {
  it("filters items by search and adds the chosen quantity, merging repeats", async () => {
    const page = openOrder({ sources: [YARD.id, WAREHOUSE.id] });
    let sheet = await openSheet(page);
    await page.user.type(within(sheet).getByPlaceholderText("Search stock items..."), "jn-");
    expect(
      within(sheet)
        .getAllByTestId(/^mobile-item-option-/)
        .map((option) => option.textContent)
    ).toEqual(["JeansJN-1"]);
    await fillSheet(page, sheet, "Jeans", "Yard", "5");
    await confirm(page, sheet);
    await waitForOrderRows(1);
    expect(await screen.findByText("5 bale of Jeans")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add Item to Order" })).toBeNull());

    sheet = await openSheet(page);
    await fillSheet(page, sheet, "Jeans", "Yard", "3");
    await confirm(page, sheet);
    await waitFor(() => expect(orderRows()).toEqual(["JeansFrom: Yard | 8 bale"]));
    expect(screen.getByTestId("transfer-order-actions")).toHaveTextContent("1 items · 8 bales");
    expect(page.writes()).toEqual([]);
  });

  it("asks for an item and a source before anything else", async () => {
    const page = openOrder({ sources: [YARD.id] });
    const sheet = await openSheet(page);
    await confirm(page, sheet);
    expect(await screen.findByText("Select a stock item and source location")).toBeInTheDocument();
    expect(orderRows()).toEqual([]);
  });

  it("asks for a positive quantity", async () => {
    const page = openOrder({ sources: [YARD.id] });
    const sheet = await openSheet(page);
    await fillSheet(page, sheet, "Jeans", "Yard", "0");
    await confirm(page, sheet);
    expect(await screen.findByText("Enter a valid quantity")).toBeInTheDocument();
    expect(orderRows()).toEqual([]);
  });

  it("refuses more than the source holds", async () => {
    const page = openOrder({ sources: [YARD.id] });
    const sheet = await openSheet(page);
    await fillSheet(page, sheet, "Jeans", "Yard", "13");
    await confirm(page, sheet);
    expect(await screen.findByText("Can add up to 12 more. Available: 12, In order: 0")).toBeInTheDocument();
    expect(orderRows()).toEqual([]);
  });

  it("refuses an item the source does not stock", async () => {
    const page = openOrder({ sources: [YARD.id, WAREHOUSE.id] });
    const sheet = await openSheet(page);
    await fillSheet(page, sheet, JEANS.name, "Warehouse", "1");
    await confirm(page, sheet);
    expect(await screen.findByText("Jeans has no available stock at Warehouse")).toBeInTheDocument();
    expect(orderRows()).toEqual([]);
  });

  it("accepts an item the inventory summary does not list", async () => {
    const page = openOrder({
      sources: [YARD.id],
      api: (api) => api.get("/api/stock-items/light", [...STOCK_ITEMS, BELTS]),
    });
    const sheet = await openSheet(page);
    await fillSheet(page, sheet, "Belts", "Yard", "2");
    await confirm(page, sheet);
    await waitFor(() => expect(orderRows()).toEqual(["BeltsFrom: Yard | 2 box"]));
  });

  it("points to Source Locations when none are chosen", async () => {
    const page = openOrder();
    const sheet = await openSheet(page);
    expect(within(sheet).getByText(/No source locations selected/)).toBeInTheDocument();
    expect(within(sheet).queryByTestId("select-mobile-source")).toBeNull();
  });
});
