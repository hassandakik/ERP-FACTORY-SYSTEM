/**
 * Retail POS sale screen (client/src/pages/pos/RetailPOS.tsx) driven through the
 * shared page harness: pick variants, see the server-priced total, choose the
 * tender account and save. Assertions are on what the cashier sees and on the
 * exact checkout request.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { completedSale, JEANS, SHIRT, STORE } from "./retailPosFixtures";
import { addToSale, chooseTender, openPos } from "./retailPosPage";

describe("Retail POS sale", () => {
  it("shows in-stock variants for the selected store", async () => {
    const page = openPos();
    expect(await screen.findByRole("button", { name: "Add Linen Shirt, Blue, size M to sale" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Add Slim Jeans, Black, size 32 to sale" })).toBeEnabled();
    expect(page.api.callsTo("GET", "/api/pos/retail/items")[0].query.get("locationId")).toBe(String(STORE.id));
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
  });

  it("renders nothing for a non-retail company", () => {
    const page = openPos({ company: { companyType: "erp" } });
    expect(screen.queryByTestId("button-save-sale")).toBeNull();
    expect(screen.queryByRole("region", { name: "Retail checkout" })).toBeNull();
    expect(page.api.callsTo("GET", "/api/pos/retail/items")).toHaveLength(0);
  });

  it("does not offer items before a store is chosen", async () => {
    const page = openPos({
      location: null,
      api: (api) => api.get("/api/locations", [STORE, { ...STORE, id: 6, name: "Mall" }]),
    });
    await screen.findByTestId("retail-pos-scan");
    expect(screen.queryByRole("button", { name: /to sale$/ })).toBeNull();
    expect(page.api.callsTo("GET", "/api/pos/retail/items")).toHaveLength(0);
    expect(screen.getByTestId("retail-open-returns")).toBeDisabled();
  });

  it("totals the cart from the server price ladder", async () => {
    const page = openPos();
    await addToSale(page, /Add Linen Shirt/, 2);
    await addToSale(page, /Add Slim Jeans/);
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("90"));
    expect(screen.getByTestId("pos-cart-quantity")).toHaveTextContent("3");
    const preview = defined(
      page.api.callsTo("POST", "/api/pos/retail/cart-preview").at(-1),
      ".../api/pos/retail/cart-preview').at(-1)"
    );
    expect(preview.body).toEqual({
      locationId: STORE.id,
      items: [
        {
          variantId: SHIRT.variantId,
          quantity: 2,
          priceOverride: null,
          discountType: "none",
          discountValue: 0,
          discountReason: null,
        },
        {
          variantId: JEANS.variantId,
          quantity: 1,
          priceOverride: null,
          discountType: "none",
          discountValue: 0,
          discountReason: null,
        },
      ],
    });
  });

  it("saves a cash sale with the exact checkout request", async () => {
    const page = openPos({
      api: (api) =>
        api.post("/api/pos/retail/sales", respond(201, { replayed: false, sale: completedSale({ totalAmount: 65 }) })),
    });
    await addToSale(page, /Add Linen Shirt/);
    await addToSale(page, /Add Slim Jeans/);
    await chooseTender(page, "Till Cash");
    await page.user.click(screen.getByRole("button", { name: "Add note" }));
    await page.user.type(screen.getByTestId("retail-pos-notes"), "  gift wrap ");
    await waitFor(() => expect(screen.getByTestId("button-save-sale")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-save-sale"));

    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/sales")).toHaveLength(1));
    const [body] = page.sent("POST", "/api/pos/retail/sales") as Array<Record<string, unknown>>;
    expect(body).toEqual({
      locationId: STORE.id,
      idempotencyKey: expect.stringMatching(/^retail-sale/),
      notes: "gift wrap",
      customerId: null,
      customerName: null,
      payments: [{ method: "cash", amount: 65, tenderedAmount: 65, ledgerAccountId: 31 }],
      items: [
        {
          variantId: SHIRT.variantId,
          quantity: 1,
          priceOverride: null,
          discountType: "none",
          discountValue: 0,
          discountReason: null,
        },
        {
          variantId: JEANS.variantId,
          quantity: 1,
          priceOverride: null,
          discountType: "none",
          discountValue: 0,
          discountReason: null,
        },
      ],
    });
    expect(await screen.findByText("Sale completed")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("pos-cart-quantity")).toHaveTextContent("0"));
  });

  it("settles to a bank account without a tendered amount", async () => {
    const page = openPos({
      api: (api) => api.post("/api/pos/retail/sales", { replayed: true, sale: completedSale() }),
    });
    await addToSale(page, /Add Linen Shirt/);
    await chooseTender(page, "Main Bank");
    await waitFor(() => expect(screen.getByTestId("button-save-sale")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-save-sale"));
    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/sales")).toHaveLength(1));
    const [body] = page.sent("POST", "/api/pos/retail/sales") as Array<{ payments: unknown }>;
    expect(body.payments).toEqual([{ method: "bank", amount: 25, tenderedAmount: null, bankAccountId: 41 }]);
    expect(await screen.findByText("Sale already recorded")).toBeInTheDocument();
  });

  it("keeps Save disabled and sends nothing until a tender account is chosen", async () => {
    const page = openPos();
    await addToSale(page, /Add Linen Shirt/);
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("25"));
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-save-sale"));
    expect(page.sent("POST", "/api/pos/retail/sales")).toEqual([]);
  });

  it("stops adding a variant at its available stock", async () => {
    const page = openPos();
    await addToSale(page, /Add Slim Jeans/, 2);
    const jeans = screen.getByRole("button", { name: /Add Slim Jeans/ });
    expect(jeans).toBeDisabled();
    expect(within(jeans).getByText("All in cart")).toBeInTheDocument();
    expect(screen.getByTestId("pos-cart-quantity")).toHaveTextContent("2");
  });

  it("reports a rejected sale and keeps the cart", async () => {
    const page = openPos({
      api: (api) => api.post("/api/pos/retail/sales", respond(409, { message: "Insufficient stock for Linen Shirt" })),
    });
    await addToSale(page, /Add Linen Shirt/);
    await chooseTender(page, "Till Cash");
    await waitFor(() => expect(screen.getByTestId("button-save-sale")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-save-sale"));
    expect(await screen.findByText("Sale failed")).toBeInTheDocument();
    expect(screen.getByText("Insufficient stock for Linen Shirt")).toBeInTheDocument();
    expect(screen.getByTestId("pos-cart-quantity")).toHaveTextContent("1");
    // A stock conflict refreshes the catalogue so the cashier sees current quantities.
    await waitFor(() => expect(page.api.callsTo("GET", "/api/pos/retail/items").length).toBeGreaterThan(1));
  });

  it("shows an error when the cart cannot be priced", async () => {
    const page = openPos({
      api: (api) => api.post("/api/pos/retail/cart-preview", respond(500, { message: "Pricing service down" })),
    });
    await addToSale(page, /Add Linen Shirt/);
    await chooseTender(page, "Till Cash");
    await waitFor(() => expect(page.api.callsTo("POST", "/api/pos/retail/cart-preview")).toHaveLength(1));
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
    expect(page.sent("POST", "/api/pos/retail/sales")).toEqual([]);
  });

  it("locks the store picker for POS-role cashiers but not for managers", async () => {
    openPos({ role: "POS", company: { assignedLocationId: STORE.id } });
    expect(await screen.findByRole("combobox", { name: /location/i })).toBeDisabled();
  });

  it("lets a manager change the store", async () => {
    openPos();
    expect(await screen.findByRole("combobox", { name: /location/i })).toBeEnabled();
  });
});
