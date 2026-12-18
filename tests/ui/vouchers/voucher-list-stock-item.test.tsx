/**
 * Stock item vouchers (client/src/pages/stock-item-vouchers/StockItemVouchers.tsx): a stock item's
 * movements for a month, with inward, outward and closing quantity and value,
 * and a link from each movement to the document that made it.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import StockItemVouchers from "@/pages/stock-item-vouchers/StockItemVouchers";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { stockItemMonth } from "./voucherListFixtures";

const ENDPOINT = "/api/stock-items/:id/vouchers/:year/:month";

function openItem(options: RenderPageOptions = {}) {
  return renderPage(<StockItemVouchers />, {
    route: "/stock-items/9/history/2026/11",
    path: "/stock-items/:id/history/:year/:month",
    ...options,
    api: (api) => {
      api.get(ENDPOINT, stockItemMonth());
      options.api?.(api);
    },
  });
}

/** The desktop table row (the phone cards repeat the same test id). */
const tableRow = (index: number) =>
  defined(
    screen.getAllByTestId(`row-txn-${index}`).find((el) => el.tagName === "TR"),
    "...}`).find((el) => el.tagName === 'TR')"
  );
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.trim());

describe("Stock item vouchers", () => {
  it("names the item and month and asks for that item's movements", async () => {
    const page = openItem();
    expect(await screen.findByTestId("text-item-name")).toHaveTextContent("Rice 25kg (RICE25) - November 2026");
    expect(page.api.callsTo("GET", ENDPOINT)[0].path).toBe("/api/stock-items/9/vouchers/2026/11");
  });

  it("shows inward and closing quantities and values per movement", async () => {
    openItem();
    await screen.findByTestId("text-item-name");
    const purchase = cells(tableRow(1));
    expect(purchase.slice(1, 3)).toEqual(["PO-77 Delta Mills", "Purchase Import"]);
    expect(purchase[3]).toBe("20");
    expect(purchase[5]).toMatch(/100/);
    expect(purchase[9]).toBe("30");
    expect(cells(tableRow(0))[1]).toBe("Opening Balance");
  });

  it("shows a POS sale at its selling price, not its cost", async () => {
    openItem();
    await screen.findByTestId("text-item-name");
    const sale = cells(tableRow(2));
    expect(sale[6]).toBe("5");
    expect(sale[7]).toMatch(/\b9\b/);
    expect(sale[8]).toMatch(/45/);
    expect(sale[9]).toBe("25");
  });

  it("totals the month's movements", async () => {
    openItem();
    const totals = defined(
      defined(
        (await screen.findAllByText("Totals")).find((el) => el.tagName === "TD"),
        "...')).find((el) => el.tagName === 'TD')"
      ).closest("tr"),
      "...> el.tagName === 'TD')!.closest('tr')"
    );
    const values = cells(totals);
    // Inward 20, outward 5, closing 25, with the matching quantity columns.
    expect([values[1], values[4], values[7]]).toEqual(["20", "5", "25"]);
    expect(values[3]).toMatch(/100/);
  });

  it("opens the purchase order and the POS sale behind a movement", async () => {
    const page = openItem();
    await screen.findByTestId("text-item-name");
    // The opening balance is not a document, so it has no link.
    expect(screen.queryByTestId("link-particulars-0")).toBeNull();
    expect(screen.getAllByTestId("link-particulars-2")[0]).toHaveTextContent("POS sale SALE-12");
    await page.user.click(screen.getAllByTestId("link-particulars-1")[0]);
    expect(page.path()).toBe("/purchase-orders/77/edit");
    expect(page.writes()).toEqual([]);
  });

  it("opens the POS sale behind a sale movement", async () => {
    const page = openItem();
    await screen.findByTestId("text-item-name");
    await page.user.click(screen.getAllByTestId("link-particulars-2")[0]);
    expect(page.path()).toBe("/pos/edit/812");
  });

  it("says when the month has no movements", async () => {
    openItem({
      api: (api) => api.get(ENDPOINT, stockItemMonth({ transactions: [], totals: stockItemMonth().totals })),
    });
    expect((await screen.findAllByText("No transactions found for this month")).length).toBeGreaterThan(0);
    expect(screen.queryByTestId("row-txn-0")).toBeNull();
  });

  it("offers a retry when the movements cannot load", async () => {
    const page = openItem({ api: (api) => api.get(ENDPOINT, respond(500, { message: "down" })) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get(ENDPOINT, stockItemMonth());
    await page.user.click(retry);
    expect(await screen.findByTestId("text-item-name")).toBeInTheDocument();
  });

  it("does not ask the server for a malformed item", async () => {
    const page = openItem({ route: "/stock-items/0/history/2026/11" });
    expect(await screen.findByRole("heading", { name: "Stock Item Vouchers" })).toBeInTheDocument();
    expect(page.api.callsTo("GET", ENDPOINT)).toHaveLength(0);
  });
});
