/**
 * Retail POS customer picker (RetailCustomerPicker) on the sale screen: walk-in
 * by default, search and pick a customer, see their account balance, sell on
 * credit to them, or quick-create one.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { completedSale, SHIRT } from "./retailPosFixtures";
import { addToSale, chooseTender, openPos, saveSale } from "./retailPosPage";

const AMINA = { id: 77, code: "RC-77", legalName: "Amina Diallo", phone: "+223 555", active: true };

function openWithCustomers(extra: Parameters<typeof openPos>[0] = {}) {
  return openPos({
    ...extra,
    api: (api) => {
      api.get("/api/pos/retail/customers", [AMINA]);
      api.get("/api/pos/retail/customers/:id/balance", { customerId: AMINA.id, balance: 120 });
      extra.api?.(api);
    },
  });
}

async function pickAmina(page: ReturnType<typeof openPos>) {
  await page.user.click(await screen.findByTestId("retail-pos-customer-open"));
  const results = await screen.findByLabelText("Customer search results");
  await page.user.click(await within(results).findByRole("button", { name: /Amina Diallo/ }));
}

describe("Retail POS customer", () => {
  it("starts as a walk-in and does not query customers until opened", async () => {
    const page = openWithCustomers();
    expect(await screen.findByText("Walk-in customer")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/pos/retail/customers")).toHaveLength(0);
  });

  it("shows the picked customer's balance owed", async () => {
    const page = openWithCustomers();
    await pickAmina(page);
    const card = await screen.findByTestId("retail-pos-customer");
    expect(within(card).getByText("Amina Diallo")).toBeInTheDocument();
    expect(await within(card).findByTestId("retail-customer-balance")).toHaveTextContent(
      /Account balance owed: .*120\.00/
    );
  });

  it("says so when no customer matches", async () => {
    const page = openWithCustomers({ api: (api) => api.get("/api/pos/retail/customers", []) });
    await page.user.click(await screen.findByTestId("retail-pos-customer-open"));
    expect(await screen.findByText("No customer matches.")).toBeInTheDocument();
  });

  it("offers a retry when the customer search fails", async () => {
    const page = openWithCustomers({
      api: (api) => api.get("/api/pos/retail/customers", respond(500, { message: "down" })),
    });
    await page.user.click(await screen.findByTestId("retail-pos-customer-open"));
    expect(await screen.findByText(/Customer search failed/)).toBeInTheDocument();
    page.api.get("/api/pos/retail/customers", [AMINA]);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /Amina Diallo/ })).toBeInTheDocument();
  });

  it("sells on the customer's account with a credit tender", async () => {
    const page = openWithCustomers({
      api: (api) =>
        api.post("/api/pos/retail/sales", { replayed: false, sale: completedSale({ customerId: AMINA.id }) }),
    });
    await addToSale(page, /Add Linen Shirt/);
    await pickAmina(page);
    await chooseTender(page, "Customer credit · Amina Diallo");
    expect(screen.getByTestId("retail-credit-amount")).toHaveTextContent(/On account: .*25\.00/);
    await saveSale(page);
    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/sales")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/retail/sales")[0]).toMatchObject({
      customerId: AMINA.id,
      customerName: "Amina Diallo",
      payments: [{ method: "credit", amount: SHIRT.price, tenderedAmount: null }],
    });
  });

  it("will not sell on credit once the customer is cleared", async () => {
    const page = openWithCustomers();
    await addToSale(page, /Add Linen Shirt/);
    await pickAmina(page);
    await chooseTender(page, "Customer credit · Amina Diallo");
    await page.user.click(screen.getByTestId("retail-pos-customer-clear"));
    expect(await screen.findByText("Choose a customer to post credit")).toBeInTheDocument();
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
    expect(page.sent("POST", "/api/pos/retail/sales")).toEqual([]);
  });

  it("quick-creates a customer and selects them", async () => {
    const page = openWithCustomers({
      api: (api) =>
        api.post("/api/pos/retail/customers", ({ body }) =>
          respond(201, { id: 78, code: "RC-78", phone: null, active: true, ...(body as object) })
        ),
    });
    await page.user.click(await screen.findByTestId("retail-pos-customer-open"));
    await page.user.click(await screen.findByTestId("retail-pos-customer-create"));
    const save = screen.getByTestId("retail-pos-customer-save");
    expect(save).toBeDisabled();
    await page.user.type(screen.getByLabelText("Customer name"), "  Kofi Mensah ");
    await page.user.type(screen.getByLabelText("Phone (optional)"), "0244");
    await page.user.click(save);
    await waitFor(() =>
      expect(page.sent("POST", "/api/pos/retail/customers")).toEqual([{ legalName: "Kofi Mensah", phone: "0244" }])
    );
    expect(await screen.findByText("Customer created")).toBeInTheDocument();
    expect(within(await screen.findByTestId("retail-pos-customer")).getByText("Kofi Mensah")).toBeInTheDocument();
  });

  it("does not offer quick-create to a view-only user", async () => {
    const page = openWithCustomers({ role: "View Only" });
    await page.user.click(await screen.findByTestId("retail-pos-customer-open"));
    await screen.findByRole("button", { name: /Amina Diallo/ });
    expect(screen.queryByTestId("retail-pos-customer-create")).toBeNull();
  });
});
