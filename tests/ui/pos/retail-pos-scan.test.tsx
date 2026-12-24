/**
 * Scanning and picking on the Retail POS: each scan tells the cashier whether the
 * item went into the sale and, when it did not, why; the picker and the cart
 * lines never offer more than the shop has.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../pageHarness";
import { completedSale, JEANS, retailItem, SHIRT, STORE } from "./retailPosFixtures";
import { addToSale, chooseTender, openPos, saveSale, scanFieldFocused } from "./retailPosPage";

type Scanned = Parameters<Parameters<NonNullable<RenderPageOptions["api"]>>[0]["get"]>[1];

async function scan(reply: Scanned, code = SHIRT.barcode, options: RenderPageOptions = {}) {
  const page = openPos({
    ...options,
    api: (api) => {
      api.get("/api/pos/retail/barcodes/:code", reply);
      options.api?.(api);
    },
  });
  await screen.findByRole("button", { name: /Add Linen Shirt/ });
  await page.user.type(screen.getByTestId("retail-pos-scan"), `${code}{Enter}`);
  return page;
}

describe("Retail POS barcode scans", () => {
  it("adds the scanned variant and says how many are in the sale", async () => {
    const page = await scan(SHIRT);
    const feedback = await screen.findByTestId("scan-feedback");
    expect(feedback).toHaveTextContent("Added to cart");
    expect(feedback).toHaveTextContent("Available here: 4 · In cart: 1");
    expect(screen.getByTestId("retail-grid-quantity-101")).toHaveTextContent("1");
    // The field is empty and focused again for the next scan.
    await scanFieldFocused();
    expect(screen.getByTestId("retail-pos-scan")).toHaveValue("");
    const [lookup] = page.api.callsTo("GET", "/api/pos/retail/barcodes/:code");
    expect(lookup.query.get("locationId")).toBe("5");
  });

  it("names the shops that do have an item which is out of stock here", async () => {
    await scan({
      ...SHIRT,
      quantity: 0,
      otherLocations: [
        { locationId: 6, locationName: "Airport", quantity: 3 },
        { locationId: 8, locationName: "Old Town", quantity: 1 },
      ],
    });
    const feedback = await screen.findByRole("alert");
    expect(feedback).toHaveTextContent("Not in stock at this location");
    expect(feedback).toHaveTextContent("Available at: Airport (3), Old Town (1)");
    expect(screen.queryByTestId("cart-line")).toBeNull();
  });

  it("says Out of stock when no shop has the item", async () => {
    await scan({ ...SHIRT, quantity: 0 });
    expect(await screen.findByRole("alert")).toHaveTextContent("Out of stock");
  });

  it("stops at the last unit", async () => {
    const page = await scan({ ...SHIRT, quantity: 1 });
    await screen.findByText("Added to cart");
    await page.user.type(screen.getByTestId("retail-pos-scan"), `${SHIRT.barcode}{Enter}`);
    expect(await screen.findByText("All available stock is already in the cart")).toBeInTheDocument();
    expect(screen.getByTestId("retail-grid-quantity-101")).toHaveTextContent("1");
  });

  it("refuses an archived item", async () => {
    await scan(respond(409, { code: "ITEM_INACTIVE", message: "Archived", item: { ...SHIRT, active: false } }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Archived item — not sold");
    expect(screen.queryByTestId("cart-line")).toBeNull();
  });

  it("clears an unknown barcode but keeps a product search", async () => {
    const page = await scan(respond(404, { message: "Not found" }), "555");
    expect(await screen.findByRole("alert")).toHaveTextContent("Unknown barcode555");
    expect(screen.getByTestId("retail-pos-scan")).toHaveValue("");
    await page.user.type(screen.getByTestId("retail-pos-scan"), "linen{Enter}");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Unknown barcodelinen"));
    expect(screen.getByTestId("retail-pos-scan")).toHaveValue("linen");
  });

  it("reports a lookup the server could not answer", async () => {
    await scan(respond(500, { message: "Catalogue offline" }));
    const feedback = await screen.findByRole("alert");
    expect(feedback).toHaveTextContent("Scan failed");
    expect(feedback).toHaveTextContent("Catalogue offline");
  });

  it("asks for a shop before looking a barcode up", async () => {
    const page = openPos({
      location: null,
      api: (api) => api.get("/api/locations", [STORE, { ...STORE, id: 6, name: "Mall" }]),
    });
    await page.user.type(await screen.findByTestId("retail-pos-scan"), "200001{Enter}");
    expect(await screen.findByText("Select a location first")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/pos/retail/barcodes/:code")).toEqual([]);
  });
});

describe("Retail POS item picker", () => {
  it("offers a retry when the shop's items cannot load", async () => {
    let fail = true;
    const page = openPos({
      api: (api) =>
        api.get("/api/pos/retail/items", () => (fail ? respond(500, { message: "Catalogue offline" }) : [SHIRT])),
    });
    const picker = await screen.findByRole("alert");
    expect(picker).toHaveTextContent("The information could not be loaded. Please try again.");
    expect(screen.queryByText("No matching retail variants.")).toBeNull();
    fail = false;
    await page.user.click(within(picker).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /Add Linen Shirt/ })).toBeInTheDocument();
  });

  it("shows the promotion price an item will sell at", async () => {
    openPos({
      api: (api) =>
        api.get("/api/pos/retail/items", [
          retailItem({
            promotion: { id: 1, name: "June", discountType: "percent", value: 20, promotionPrice: 20 },
          }),
        ]),
    });
    expect(await screen.findByRole("button", { name: /Add Linen Shirt/ })).toHaveTextContent("20.00");
  });
});

describe("Retail POS cart lines", () => {
  it("changes and removes quantities", async () => {
    const page = openPos();
    await addToSale(page, /Add Slim Jeans/);
    await page.user.click(screen.getByRole("button", { name: /Increase .*Slim Jeans/ }));
    expect(screen.getByTestId("retail-grid-quantity-102")).toHaveTextContent("2");
    // Two pairs in stock: a third is not offered.
    expect(screen.getByRole("button", { name: /Increase .*Slim Jeans/ })).toBeDisabled();
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("80.00"));

    await page.user.click(screen.getByRole("button", { name: /Decrease .*Slim Jeans/ }));
    await page.user.click(screen.getByRole("button", { name: /Decrease .*Slim Jeans/ }));
    expect(screen.getByTestId("retail-grid-quantity-102")).toHaveTextContent("1");
    await page.user.click(screen.getByRole("button", { name: /Remove .*Slim Jeans/ }));
    expect(screen.queryByTestId("cart-line")).toBeNull();
  });

  it("says a repeated checkout was already saved", async () => {
    const page = openPos({
      api: (api) => api.post("/api/pos/retail/sales", { replayed: true, sale: completedSale({ id: 920 }) }),
    });
    await addToSale(page, /Add Linen Shirt/);
    await chooseTender(page, "Till Cash");
    await saveSale(page);
    expect(await screen.findByText("Sale already recorded")).toBeInTheDocument();
    expect(screen.getByText("This checkout was already saved. Stock was not deducted twice.")).toBeInTheDocument();
  });

  it("reloads stock when another till sold the item first", async () => {
    let quantity = 4;
    const page = openPos({
      api: (api) => {
        api.get("/api/pos/retail/items", () => [{ ...SHIRT, quantity }, JEANS]);
        api.post("/api/pos/retail/sales", () => {
          quantity = 1;
          return respond(409, { message: "Insufficient stock for Linen Shirt" });
        });
      },
    });
    await addToSale(page, /Add Linen Shirt/, 2);
    await chooseTender(page, "Till Cash");
    await saveSale(page);
    expect(await screen.findByText("Sale failed")).toBeInTheDocument();
    expect(await screen.findByText("Above available stock (1)")).toBeInTheDocument();
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
  });
});
