/**
 * POS Item Replacement (client/src/pages/item-replacement/POSItemReplacement.tsx): pick a shop
 * and the wrongly entered item, enter replacement quantities on matching POS
 * lines and apply them in one request.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import POSItemReplacement from "@/pages/item-replacement/POSItemReplacement";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const ITEMS = [
  { id: 1, name: "Rice 25kg", code: "C1" },
  { id: 2, name: "Rice 50kg", code: "C2" },
  { id: 3, name: "Old Sugar", code: "C3", active: false },
];

function candidate(saleItemId: number, voucherId: number, quantity: string) {
  return {
    saleItemId,
    voucherId,
    voucherNumber: `SV-${voucherId}`,
    voucherDate: "2026-11-20",
    description: null,
    locationId: 7,
    shiftId: null,
    isCreditSale: false,
    stockItemId: 1,
    stockItemName: "Rice 25kg",
    stockItemCode: "C1",
    quantity,
    sellingPrice: "30.00",
    totalSales: String(Number(quantity) * 30),
  };
}

const ROWS = [candidate(71, 19, "4"), candidate(72, 19, "1"), candidate(81, 20, "2")];

function openReplacement(options: RenderPageOptions = {}) {
  return renderPage(<POSItemReplacement />, {
    ...options,
    api: (api) => {
      api.get("/api/locations", [
        { id: 7, name: "Market Shop" },
        { id: 9, name: "Closed Shop", active: false },
      ]);
      api.get("/api/stock-items/light", ITEMS);
      api.get("/api/pos/item-replacements/candidates", { rows: ROWS, count: 3, capped: false });
      api.get("/api/pos/item-replacements/last-sold-price", { sellingPrice: "62.50" });
      options.api?.(api);
    },
  });
}

async function chooseItem(page: RenderedPage, testId: string, name: string) {
  await page.user.click(screen.getByTestId(testId));
  await page.user.click(await screen.findByRole("option", { name }));
}

async function chooseShopAndWrongItem(page: RenderedPage) {
  await page.user.click(screen.getByTestId("select-pos-replacement-location"));
  await page.user.click(await screen.findByRole("option", { name: "Market Shop" }));
  await chooseItem(page, "button-pos-replacement-source-0", "Rice 25kg");
}

describe("POS item replacement", () => {
  it("asks for a shop and item before loading sales, and hides inactive choices", async () => {
    const page = openReplacement();
    expect(screen.getByText("Choose a location and the wrong item to load matching POS sales.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("select-pos-replacement-location"));
    expect(await screen.findByRole("option", { name: "Market Shop" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Closed Shop" })).toBeNull();
    expect(page.api.callsTo("GET", "/api/pos/item-replacements/candidates")).toHaveLength(0);
  });

  it("loads matching POS lines for the chosen shop and item", async () => {
    const page = openReplacement();
    await chooseShopAndWrongItem(page);
    expect(await screen.findByText("3 matching POS lines")).toBeInTheDocument();
    expect(screen.getAllByText("SV-19")).toHaveLength(2);
    const [call] = page.api.callsTo("GET", "/api/pos/item-replacements/candidates");
    expect(call.query.get("locationId")).toBe("7");
    expect(call.query.get("stockItemId")).toBe("1");
  });

  it("explains when no sales match", async () => {
    const page = openReplacement({
      api: (api) => api.get("/api/pos/item-replacements/candidates", { rows: [], count: 0, capped: false }),
    });
    await chooseShopAndWrongItem(page);
    expect(
      await screen.findByText("No matching sales found for this item, location, and date range.")
    ).toBeInTheDocument();
  });

  it("applies replacement quantities with the exact request and summarises the change", async () => {
    const page = openReplacement({
      api: (api) =>
        api.post("/api/pos/item-replacements", {
          message: "ok",
          updatedVoucherIds: [19, 20],
          replacedQuantity: "5",
          replacementsApplied: 2,
        }),
    });
    await chooseShopAndWrongItem(page);
    await chooseItem(page, "button-pos-replacement-target-0", "Rice 50kg");
    expect((await screen.findByText(/Last sold at this location:/)).parentElement).toHaveTextContent(/62\.50/);

    await page.user.type(await screen.findByTestId("input-pos-replacement-qty-71"), "3");
    const row81 = defined(
      screen.getByTestId("input-pos-replacement-qty-81").closest("tr"),
      "...os-replacement-qty-81').closest('tr')"
    );
    await page.user.click(within(row81).getByRole("button", { name: "All" }));

    expect(screen.getByText(/Replace 5 qty from Rice 25kg → Rice 50kg/)).toBeInTheDocument();
    expect(screen.getByText(/2 sale lines across 2 POS sales/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-apply-pos-item-replacements"));

    await waitFor(() => expect(page.sent("POST", "/api/pos/item-replacements")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/item-replacements")[0]).toEqual({
      locationId: 7,
      replacements: [
        { saleItemId: 71, replacementStockItemId: 2, quantity: 3 },
        { saleItemId: 81, replacementStockItemId: 2, quantity: 2 },
      ],
    });
    expect(await screen.findByText("5 qty replaced across 2 sales.")).toBeInTheDocument();
  });

  it("blocks a quantity above what was sold and sends nothing", async () => {
    const page = openReplacement();
    await chooseShopAndWrongItem(page);
    await chooseItem(page, "button-pos-replacement-target-0", "Rice 50kg");
    await page.user.type(await screen.findByTestId("input-pos-replacement-qty-72"), "2");
    expect(screen.getByText("Max 1")).toBeInTheDocument();
    expect(screen.getByTestId("button-apply-pos-item-replacements")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-apply-pos-item-replacements"));
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused replacement", async () => {
    const page = openReplacement({
      api: (api) => api.post("/api/pos/item-replacements", respond(409, { message: "Sale SV-19 is locked" })),
    });
    await chooseShopAndWrongItem(page);
    await chooseItem(page, "button-pos-replacement-target-0", "Rice 50kg");
    await page.user.type(await screen.findByTestId("input-pos-replacement-qty-71"), "1");
    await page.user.click(screen.getByTestId("button-apply-pos-item-replacements"));
    expect(await screen.findByText("Replacement failed")).toBeInTheDocument();
    expect(screen.getByText("Sale SV-19 is locked")).toBeInTheDocument();
  });

  it("lets a View Only user review lines but not apply them", async () => {
    const page = openReplacement({ role: "View Only" });
    await chooseShopAndWrongItem(page);
    await chooseItem(page, "button-pos-replacement-target-0", "Rice 50kg");
    await page.user.type(await screen.findByTestId("input-pos-replacement-qty-71"), "1");
    expect(screen.getByText(/Replace 1 qty from Rice 25kg/)).toBeInTheDocument();
    expect(screen.queryByTestId("button-apply-pos-item-replacements")).toBeNull();
  });
});
