/**
 * POS price list in All Locations mode: one editable price column per master
 * location, plus the Excel template upload (preview, confirm, bulk update).
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import POSPriceList from "@/pages/pos/POSPriceList";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { BLUE, BRANCH, MAIN, priceWorkbook, RED, servePriceList } from "./posPriceListFixtures";

async function openAllLocations(options: RenderPageOptions = {}) {
  const page = renderPage(<POSPriceList />, {
    ...options,
    api: (api) => {
      servePriceList(api);
      options.api?.(api);
    },
  });
  await page.user.click(await screen.findByTestId("button-location-all"));
  await screen.findByTestId(`row-price-${BLUE.stockItemId}`);
  return page;
}

async function uploadPrices(
  page: Awaited<ReturnType<typeof openAllLocations>>,
  rows: Array<Record<string, string | number>>
) {
  await page.user.upload(screen.getByTestId("input-import-price-file"), await priceWorkbook(rows));
}

describe("POS price list – all locations", () => {
  it("shows each master location's price and the total quantity", async () => {
    await openAllLocations();
    expect(screen.getByTestId(`cell-price-${BLUE.stockItemId}-${MAIN.id}`)).toHaveTextContent("$ 20");
    expect(screen.getByTestId(`cell-price-${BLUE.stockItemId}-${BRANCH.id}`)).toHaveTextContent("$ 22");
    // A location without its own price falls back to the item's base price.
    expect(screen.getByTestId(`cell-price-${RED.stockItemId}-${MAIN.id}`)).toHaveTextContent("—");
    expect(screen.getByTestId(`text-total-qty-${BLUE.stockItemId}`)).toHaveTextContent("8");
  });

  it("edits one location's price with Enter", async () => {
    const page = await openAllLocations({
      api: (api) => api.post("/api/stock-items/:id/location-prices", { ok: true }),
    });
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}-${BRANCH.id}`));
    const input = await screen.findByTestId(`input-price-${BLUE.stockItemId}-${BRANCH.id}`);
    await page.user.clear(input);
    await page.user.type(input, "24{Enter}");
    await waitFor(() => expect(page.sent("POST", "/api/stock-items/101/location-prices")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-items/101/location-prices")[0]).toEqual({
      locationId: BRANCH.id,
      sellingPrice: "24",
    });
  });

  it("reports a failed master price load", async () => {
    const page = renderPage(<POSPriceList />, {
      api: (api) => {
        servePriceList(api);
        api.get("/api/pos/price-list-by-masters", respond(500, { message: "Masters unavailable" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-location-all"));
    expect(await screen.findByText("Masters unavailable")).toBeInTheDocument();
  });

  it("previews an uploaded price sheet and sends the confirmed prices in one request", async () => {
    const page = await openAllLocations({
      api: (api) => api.post("/api/stock-items/bulk-update-prices", { message: "Updated 2 prices" }),
    });
    await uploadPrices(page, [
      { Code: "A101", "Item Name": "Blue Shirt", Group: "Clothes", Main: 21.5, Branch: "" },
      { Code: "A102", "Item Name": "Red Shirt", Group: "Clothes", Main: "", Branch: 30 },
      { Code: "A103", "Item Name": "Blank", Group: "Clothes", Main: "", Branch: "" },
    ]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Ready to update/)).toHaveTextContent(
      "Ready to update 2 items across 2 location(s)"
    );
    expect(within(dialog).getByText("21.50")).toBeInTheDocument();
    const confirmUpload = within(dialog).getByTestId("button-import-confirm");
    await waitFor(() => {
      expect(confirmUpload).toBeEnabled();
      expect(getComputedStyle(dialog).pointerEvents).not.toBe("none");
      expect(getComputedStyle(confirmUpload).pointerEvents).not.toBe("none");
    });
    await page.user.click(confirmUpload);

    await waitFor(() => expect(page.sent("POST", "/api/stock-items/bulk-update-prices")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-items/bulk-update-prices")[0]).toEqual({
      prices: [
        { barcode: "A101", sellingPrice: "21.50", locationId: MAIN.id },
        { barcode: "A102", sellingPrice: "30.00", locationId: BRANCH.id },
      ],
    });
    expect(await screen.findByText("Price list uploaded")).toBeInTheDocument();
    expect(screen.getByText("Updated 2 prices")).toBeInTheDocument();
  });

  it("refuses a sheet with no location columns and sends nothing", async () => {
    const page = await openAllLocations();
    await uploadPrices(page, [{ Code: "A101", "Item Name": "Blue Shirt", Warehouse: 10 }]);
    expect(await screen.findByText("No location columns found")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("refuses a sheet whose price cells are all blank", async () => {
    const page = await openAllLocations();
    await uploadPrices(page, [{ Code: "A101", "Item Name": "Blue Shirt", Main: "", Branch: "" }]);
    expect(await screen.findByText("No prices to update")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("reads thousands separators", async () => {
    const page = await openAllLocations();
    await uploadPrices(page, [{ Code: "A101", "Item Name": "Blue Shirt", Main: "1,250", Branch: 0 }]);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(/1,?250/);
  });

  it("refuses a sheet with a price it cannot read", async () => {
    const page = await openAllLocations();
    await uploadPrices(page, [
      { Code: "A101", "Item Name": "Blue Shirt", Main: 25, Branch: "" },
      { Code: "A102", "Item Name": "Red Shirt", Main: 25, Branch: "12,50" },
    ]);
    expect(await screen.findByText(/Row 3, Branch: "12,50" is not a price/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("does not save prices that were only passed through", async () => {
    const page = await openAllLocations();
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}-${MAIN.id}`));
    await screen.findByTestId(`input-price-${BLUE.stockItemId}-${MAIN.id}`);
    await page.user.keyboard("{ArrowRight}");
    const branch = await screen.findByTestId(`input-price-${BLUE.stockItemId}-12`);
    await waitFor(() => expect(branch).toHaveFocus());
    await page.user.tab();
    await waitFor(() => expect(screen.queryByTestId(`input-price-${BLUE.stockItemId}-12`)).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("keeps the preview open when the bulk update fails", async () => {
    const page = await openAllLocations({
      api: (api) => api.post("/api/stock-items/bulk-update-prices", respond(400, { message: "Unknown code A101" })),
    });
    await uploadPrices(page, [{ Code: "A101", "Item Name": "Blue Shirt", Main: 25 }]);
    const dialog = await screen.findByRole("dialog");
    const confirmUpload = within(dialog).getByTestId("button-import-confirm");
    await waitFor(() => {
      expect(confirmUpload).toBeEnabled();
      expect(getComputedStyle(dialog).pointerEvents).not.toBe("none");
      expect(getComputedStyle(confirmUpload).pointerEvents).not.toBe("none");
    });
    await page.user.click(confirmUpload);
    expect(await screen.findByText("Upload failed")).toBeInTheDocument();
    expect(screen.getByText("Unknown code A101")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("offers no upload or editing to a View Only role", async () => {
    const page = await openAllLocations({ role: "View Only" });
    expect(screen.queryByTestId("button-upload-price-list")).toBeNull();
    expect(screen.queryByTestId("input-import-price-file")).toBeNull();
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}-${MAIN.id}`));
    expect(screen.queryByTestId(`input-price-${BLUE.stockItemId}-${MAIN.id}`)).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
