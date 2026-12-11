/**
 * Retail exchanges (RetailExchangeDialog), opened from a found sale in the
 * return dialog: the customer returns part of the sale and takes scanned
 * replacements; the screen shows who pays whom and posts one exchange.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../pageHarness";
import { completedSale, JEANS, returnableSale, STORE } from "./retailPosFixtures";
import { openPos } from "./retailPosPage";

async function openExchange(options: RenderPageOptions = {}, sale = returnableSale()) {
  const page = openPos({
    ...options,
    api: (api) => {
      api.get("/api/pos/retail/sales/search", [sale]);
      api.get("/api/pos/retail/barcodes/:code", ({ params }) =>
        params.code === JEANS.barcode ? JEANS : respond(404, { message: "Not found" })
      );
      options.api?.(api);
    },
  });
  const open = await screen.findByTestId("retail-open-returns");
  await waitFor(() => expect(open).toBeEnabled());
  await page.user.click(open);
  const finder = await screen.findByRole("dialog", { name: "Return or exchange retail items" });
  await page.user.type(within(finder).getByRole("textbox", { name: "Find original retail sale" }), "Linen");
  await page.user.click(within(finder).getByRole("button", { name: "Find sale" }));
  await page.user.click(await within(finder).findByRole("button", { name: "Select" }));
  await page.user.click(within(finder).getByRole("button", { name: "Exchange" }));
  const dialog = await screen.findByRole("dialog", { name: `Exchange · Sale #${sale.id}` });
  return { page, dialog };
}

async function scanReplacement(
  page: Awaited<ReturnType<typeof openExchange>>["page"],
  dialog: HTMLElement,
  code: string
) {
  await page.user.type(within(dialog).getByPlaceholderText("Scan the replacement item"), `${code}{Enter}`);
}

describe("Retail POS exchanges", () => {
  it("charges the difference for a dearer replacement and posts the exchange", async () => {
    const { page, dialog } = await openExchange({
      api: (api) =>
        api.post("/api/pos/retail/exchanges", { replayed: false, balanceDue: 15, sale: completedSale({ id: 913 }) }),
    });
    await page.user.click(
      within(dialog).getByRole("button", { name: "Increase exchange return quantity for Linen Shirt" })
    );
    await scanReplacement(page, dialog, JEANS.barcode);
    expect(
      await within(dialog).findByRole("button", { name: "Remove Slim Jeans from the exchange" })
    ).toBeInTheDocument();

    // Returned 25, new item 40: the customer pays 15.
    await waitFor(() => expect(within(dialog).getByTestId("exchange-balance")).toHaveTextContent("15.00"));
    expect(within(dialog).getByText("Customer pays")).toBeInTheDocument();

    await page.user.click(within(dialog).getByRole("combobox", { name: "Payment account" }));
    await page.user.click(await screen.findByRole("option", { name: "Till Cash" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Complete exchange" }));

    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/exchanges")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/retail/exchanges")[0]).toEqual({
      idempotencyKey: expect.stringMatching(/^retail-exchange/),
      saleId: 812,
      locationId: STORE.id,
      returnItems: [{ saleItemId: 1, quantity: 1, restock: true }],
      newItems: [{ variantId: JEANS.variantId, quantity: 1 }],
      payments: [{ method: "cash", amount: 40, tenderedAmount: 40, ledgerAccountId: 31 }],
      refundDestination: "original",
    });
    // Scope to the toast itself: Radix also mounts a short-lived screen-reader copy of its text.
    const toast = (await screen.findByText("Exchange completed")).closest("li");
    expect(toast).toHaveTextContent(/Customer pays: .*15\.00$/);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows a refund when the returned value exceeds the replacement", async () => {
    const { page, dialog } = await openExchange();
    await page.user.click(
      within(dialog).getByRole("button", { name: "Increase exchange return quantity for Linen Shirt" })
    );
    await page.user.click(
      within(dialog).getByRole("button", { name: "Increase exchange return quantity for Linen Shirt" })
    );
    await page.user.click(
      within(dialog).getByRole("button", { name: "Increase exchange return quantity for Slim Jeans" })
    );
    await scanReplacement(page, dialog, JEANS.barcode);
    // Returned 2 × 25 + 40 = 90, new item 40: 50 back to the customer.
    await waitFor(() => expect(within(dialog).getByTestId("exchange-balance")).toHaveTextContent("50.00"));
    expect(within(dialog).getByText("Refund to customer")).toBeInTheDocument();
  });

  it("will not post an exchange with nothing returned", async () => {
    const { page, dialog } = await openExchange();
    await scanReplacement(page, dialog, JEANS.barcode);
    await within(dialog).findByRole("button", { name: "Remove Slim Jeans from the exchange" });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Complete exchange" })).toBeEnabled());
    await page.user.click(within(dialog).getByRole("button", { name: "Complete exchange" }));
    expect(await screen.findByText("Choose what is returned and what the customer takes")).toBeInTheDocument();
    expect(page.writes().filter((write) => write.path !== "/api/pos/retail/cart-preview")).toEqual([]);
  });

  it("asks for a payment account before posting", async () => {
    const { page, dialog } = await openExchange();
    await page.user.click(
      within(dialog).getByRole("button", { name: "Increase exchange return quantity for Linen Shirt" })
    );
    await scanReplacement(page, dialog, JEANS.barcode);
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Complete exchange" })).toBeEnabled());
    await page.user.click(within(dialog).getByRole("button", { name: "Complete exchange" }));
    expect(await screen.findByText("Select an account for each replacement payment")).toBeInTheDocument();
    expect(page.sent("POST", "/api/pos/retail/exchanges")).toEqual([]);
  });

  it("reports an unknown replacement barcode", async () => {
    const { page, dialog } = await openExchange();
    await scanReplacement(page, dialog, "999999");
    expect(await screen.findByText("Barcode not found")).toBeInTheDocument();
    expect(screen.getByText("Unknown barcode 999999")).toBeInTheDocument();
  });

  it("removes a scanned replacement", async () => {
    const { page, dialog } = await openExchange();
    await scanReplacement(page, dialog, JEANS.barcode);
    await page.user.click(await within(dialog).findByRole("button", { name: "Remove Slim Jeans from the exchange" }));
    expect(within(dialog).queryByRole("button", { name: "Remove Slim Jeans from the exchange" })).toBeNull();
    expect(within(dialog).getByTestId("exchange-balance")).toHaveTextContent("0.00");
  });
});
