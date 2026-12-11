/**
 * ERP Point of Sale (client/src/pages/pos/POS.tsx): choose a shop, build the
 * sale in the keyboard grid, settle it to a cash account and save.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import { openErpPos, pickItem, setCell, SHOP } from "./erpPosPage";

describe("ERP POS sale", () => {
  it("asks an admin to choose a shop first", async () => {
    const page = openErpPos({ location: null });
    expect(await screen.findByRole("heading", { name: "Point of Sale" })).toBeInTheDocument();
    await page.user.click(await screen.findByTestId("card-pos-location-8"));
    expect(await screen.findByRole("combobox", { name: "Item, line 1" })).toBeInTheDocument();
    await waitFor(() => expect(page.api.callsTo("GET", "/api/locations/8/inventory")).toHaveLength(1));
  });

  it("shows a retry when the shop inventory cannot load", async () => {
    const page = openErpPos({
      api: (api) => api.get("/api/locations/:id/inventory", respond(500, { message: "down" })),
    });
    expect(await screen.findByText("Inventory unavailable")).toBeInTheDocument();
    page.api.get("/api/locations/:id/inventory", []);
    await page.user.click(screen.getByRole("button", { name: "Retry inventory" }));
    expect(await screen.findByRole("combobox", { name: "Item, line 1" })).toBeInTheDocument();
  });

  it("prices a line from quantity × rate and totals the cart", async () => {
    const page = openErpPos();
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "3");
    await setCell(page, "Rate, line 1", "30");
    expect(screen.getByRole("textbox", { name: "Amt, line 1" })).toHaveValue("$ 90");
    expect(screen.getByTestId("pos-cart-quantity")).toHaveTextContent("3");
  });

  it("will not save without a payment account", async () => {
    const page = openErpPos();
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "2");
    await setCell(page, "Rate, line 1", "30");
    await page.user.click(screen.getByTestId("button-save-sale"));
    expect(await screen.findByText("Please select a payment account")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("saves a cash sale with the exact request", async () => {
    const page = openErpPos({
      api: (api) => api.post("/api/pos/sales", { voucher: { id: 900, voucherNumber: "SALE-900" } }),
    });
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "2");
    await setCell(page, "Rate, line 1", "30");
    await pickItem(page, 1, "Sugar");
    await setCell(page, "Qty, line 2", "1");
    await setCell(page, "Rate, line 2", "55.5");
    await page.user.type(screen.getByTestId("input-notes"), "Delivered");
    await page.user.click(screen.getByTestId("select-payment-account"));
    await page.user.click(await screen.findByRole("option", { name: "Shop Cash" }));
    const saleDate = (screen.getByTestId("input-sale-date") as HTMLInputElement).value;
    await page.user.click(screen.getByTestId("button-save-sale"));

    await waitFor(() => expect(page.sent("POST", "/api/pos/sales")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/sales")[0]).toEqual({
      locationId: SHOP.id,
      clientSaleId: expect.any(String),
      paymentAccountType: "cash",
      paymentAccountId: 31,
      isCreditSale: false,
      notes: "Delivered",
      voucherDate: saleDate,
      currency: "USD",
      items: [
        {
          stockItemId: 1,
          quantity: "2",
          rate: "30.000000",
          stockItemName: "Rice 25kg",
          stockItemCode: "C1",
          configuredPrice: 30,
        },
        {
          stockItemId: 2,
          quantity: "1",
          rate: "55.500000",
          stockItemName: "Sugar 50kg",
          stockItemCode: "C2",
          configuredPrice: 55,
        },
      ],
    });
    expect(await screen.findByText("Sale Saved")).toBeInTheDocument();
    expect(screen.getByText("Sale SALE-900 has been saved successfully.")).toBeInTheDocument();
  });

  it("settles to a bank account", async () => {
    const page = openErpPos({
      api: (api) => api.post("/api/pos/sales", { voucher: { id: 901, voucherNumber: "SALE-901" } }),
    });
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "1");
    await setCell(page, "Rate, line 1", "30");
    await page.user.click(screen.getByRole("combobox", { name: "Payment method" }));
    await page.user.click(await screen.findByRole("option", { name: "Bank" }));
    await page.user.click(screen.getByTestId("select-payment-account"));
    await page.user.click(await screen.findByRole("option", { name: "City Bank" }));
    await page.user.click(screen.getByTestId("button-save-sale"));
    await waitFor(() => expect(page.sent("POST", "/api/pos/sales")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/sales")[0]).toMatchObject({ paymentAccountType: "bank", paymentAccountId: 41 });
  });

  it("records a credit sale against the chosen customer, and requires one", async () => {
    const page = openErpPos({
      api: (api) => api.post("/api/pos/sales", { voucher: { id: 902, voucherNumber: "SALE-902" } }),
    });
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "1");
    await setCell(page, "Rate, line 1", "30");
    await page.user.click(screen.getByTestId("toggle-credit-sale"));
    await page.user.click(screen.getByTestId("button-save-sale"));
    expect(await screen.findByText("Please select a customer for credit sale")).toBeInTheDocument();
    expect(page.sent("POST", "/api/pos/sales")).toEqual([]);

    await page.user.click(screen.getByTestId("select-customer"));
    await page.user.click(await screen.findByRole("option", { name: "Ahmed Traders" }));
    await page.user.click(screen.getByTestId("button-save-sale"));
    await waitFor(() => expect(page.sent("POST", "/api/pos/sales")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/sales")[0]).toMatchObject({
      isCreditSale: true,
      paymentAccountType: "credit",
      paymentAccountId: 61,
    });
  });

  it("drops a removed line from the cart totals", async () => {
    const page = openErpPos();
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "2");
    await pickItem(page, 1, "Sugar");
    await setCell(page, "Qty, line 2", "5");
    await waitFor(() => expect(screen.getByTestId("pos-cart-quantity")).toHaveTextContent("7"));
    await page.user.click(screen.getByRole("button", { name: "Remove line 2" }));
    await waitFor(() => expect(screen.getByTestId("pos-cart-quantity")).toHaveTextContent("2"));
  });

  it("disables saving for a view-only POS account", async () => {
    const page = openErpPos({ user: { posViewOnly: true } });
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "1");
    await setCell(page, "Rate, line 1", "30");
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-save-sale"));
    expect(page.writes()).toEqual([]);
  });

  it("reports a rejected sale", async () => {
    const page = openErpPos({
      api: (api) => api.post("/api/pos/sales", respond(422, { message: "Closed accounting period" })),
    });
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "1");
    await setCell(page, "Rate, line 1", "30");
    await page.user.click(screen.getByTestId("select-payment-account"));
    await page.user.click(await screen.findByRole("option", { name: "Shop Cash" }));
    await page.user.click(screen.getByTestId("button-save-sale"));
    expect(await screen.findByText("Closed accounting period")).toBeInTheDocument();
  });
});
