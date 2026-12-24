/**
 * Less common returns from the POS screen: account credit, going back to the
 * results, a refused return tried again, and reprinting from the search.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../pageHarness";
import { returnableSale } from "./retailPosFixtures";
import { openPos } from "./retailPosPage";

const RETURNS = "/api/pos/retail/sales/812/returns";

async function chooseSale(sale = returnableSale(), options: RenderPageOptions = {}) {
  const page = openPos({
    ...options,
    api: (api) => {
      api.get("/api/pos/retail/sales/search", [sale]);
      options.api?.(api);
    },
  });
  const open = await screen.findByTestId("retail-open-returns");
  await waitFor(() => expect(open).toBeEnabled());
  await page.user.click(open);
  const dialog = await screen.findByRole("dialog", { name: "Return or exchange retail items" });
  await page.user.type(within(dialog).getByRole("textbox", { name: "Find original retail sale" }), "Linen{Enter}");
  await page.user.click(await within(dialog).findByRole("button", { name: "Select" }));
  return { page, dialog };
}

const more = (dialog: HTMLElement, item: string) =>
  within(dialog).getByRole("button", { name: `Increase return quantity for ${item}` });

describe("Retail POS return options", () => {
  it("credits a manager's return to the customer's account", async () => {
    const { page, dialog } = await chooseSale(returnableSale({ customerId: 9, customerName: "Mary Banda" }), {
      api: (api) =>
        api.post("/api/pos/retail/sales/:id/returns", { replayed: false, refundAmount: 25, sale: returnableSale() }),
    });
    expect(within(dialog).getByText("Mary Banda")).toBeInTheDocument();
    await page.user.click(more(dialog, "Linen Shirt"));
    await page.user.click(within(dialog).getByRole("combobox", { name: "Refund destination" }));
    await page.user.click(await screen.findByRole("option", { name: /Customer account credit/ }));
    await page.user.type(within(dialog).getByRole("textbox", { name: "Return reason" }), "  Wrong size ");
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm return" }));
    await waitFor(() => expect(page.sent("POST", RETURNS)).toHaveLength(1));
    expect(page.sent("POST", RETURNS)[0]).toMatchObject({
      refundDestination: "customer_credit",
      notes: "Wrong size",
      items: [{ saleItemId: 1, quantity: 1, restock: true }],
    });
    const toast = (await screen.findByText("Return completed")).closest("li");
    expect(toast).toHaveTextContent("Credited to customer account");
  });

  it("keeps a refused return open, retries under the same key, and uses a new key once it changes", async () => {
    const { page, dialog } = await chooseSale(returnableSale(), {
      api: (api) => api.post("/api/pos/retail/sales/:id/returns", respond(409, { message: "Shift is closed" })),
    });
    await page.user.click(more(dialog, "Linen Shirt"));
    const confirm = within(dialog).getByRole("button", { name: "Confirm return" });
    await page.user.click(confirm);
    expect(await screen.findByText("Shift is closed")).toBeInTheDocument();
    await waitFor(() => expect(confirm).toBeEnabled());
    await page.user.click(confirm);
    await waitFor(() => expect(page.sent("POST", RETURNS)).toHaveLength(2));
    await waitFor(() => expect(confirm).toBeEnabled());
    await page.user.click(more(dialog, "Slim Jeans"));
    await page.user.click(confirm);
    await waitFor(() => expect(page.sent("POST", RETURNS)).toHaveLength(3));
    const keys = page.sent("POST", RETURNS).map((body) => (body as { idempotencyKey: string }).idempotencyKey);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("goes back to the results and forgets the chosen quantities", async () => {
    const { page, dialog } = await chooseSale();
    await page.user.click(more(dialog, "Linen Shirt"));
    expect(within(dialog).getByRole("button", { name: "Confirm return" })).toBeEnabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Back to results" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Select" }));
    expect(within(dialog).getByRole("button", { name: "Confirm return" })).toBeDisabled();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.sent("POST", RETURNS)).toEqual([]);
  });
});
