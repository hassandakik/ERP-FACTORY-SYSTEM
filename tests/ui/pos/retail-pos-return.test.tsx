/**
 * Retail returns from the POS screen (RetailReturnDialog): find the original
 * sale, choose quantities and refund destination, and post the return.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../pageHarness";
import { returnableSale, STORE } from "./retailPosFixtures";
import { openPos } from "./retailPosPage";

async function openReturns(options: RenderPageOptions = {}, sales = [returnableSale()]) {
  const page = openPos({
    ...options,
    api: (api) => {
      api.get("/api/pos/retail/sales/search", sales);
      options.api?.(api);
    },
  });
  const open = await screen.findByTestId("retail-open-returns");
  await waitFor(() => expect(open).toBeEnabled());
  await page.user.click(open);
  const dialog = await screen.findByRole("dialog", { name: "Return or exchange retail items" });
  return { page, dialog };
}

async function findSale(page: Awaited<ReturnType<typeof openReturns>>["page"], dialog: HTMLElement, term: string) {
  await page.user.type(within(dialog).getByRole("textbox", { name: "Find original retail sale" }), term);
  await page.user.click(within(dialog).getByRole("button", { name: "Find sale" }));
}

describe("Retail POS returns", () => {
  it("looks a receipt number up and lists the matching sale", async () => {
    const { page, dialog } = await openReturns();
    expect(within(dialog).getByText("Search a receipt or item to find a transaction.")).toBeInTheDocument();
    await findSale(page, dialog, "#812");
    expect(await within(dialog).findByText(/Sale #812/)).toHaveTextContent("90.00");
    const [lookup] = page.api.callsTo("GET", "/api/pos/retail/sales/search");
    expect(Object.fromEntries(lookup.query)).toEqual({ locationId: String(STORE.id), limit: "25", receipt: "#812" });
  });

  it("retries an all-digit term as a barcode when no receipt matches", async () => {
    const { page, dialog } = await openReturns({
      api: (api) =>
        api.get("/api/pos/retail/sales/search", ({ query }) => (query.has("receipt") ? [] : [returnableSale()])),
    });
    await findSale(page, dialog, "200001");
    expect(await within(dialog).findByText(/Sale #812/)).toBeInTheDocument();
    const lookups = page.api
      .callsTo("GET", "/api/pos/retail/sales/search")
      .map((call) => Object.fromEntries(call.query));
    expect(lookups.map((query) => query.receipt ?? `barcode:${query.barcode}`)).toEqual(["200001", "barcode:200001"]);
  });

  it("asks for a search term instead of sending an empty lookup", async () => {
    const { page, dialog } = await openReturns();
    await page.user.click(within(dialog).getByRole("button", { name: "Find sale" }));
    expect(await screen.findByText("Enter a receipt number or item name / barcode")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/pos/retail/sales/search")).toHaveLength(0);
  });

  it("reports a failed lookup", async () => {
    const { page, dialog } = await openReturns({
      api: (api) => api.get("/api/pos/retail/sales/search", respond(500, { message: "Search unavailable" })),
    });
    await findSale(page, dialog, "Linen");
    expect(await screen.findByText("Sale lookup failed")).toBeInTheDocument();
    expect(screen.getByText("Search unavailable")).toBeInTheDocument();
  });

  it("refunds chosen quantities to the original tenders with the exact request", async () => {
    const { page, dialog } = await openReturns({
      api: (api) =>
        api.post("/api/pos/retail/sales/:id/returns", { replayed: false, refundAmount: 65, sale: returnableSale() }),
    });
    await findSale(page, dialog, "Linen");
    await page.user.click(await within(dialog).findByRole("button", { name: "Select" }));
    const confirm = within(dialog).getByRole("button", { name: "Confirm return" });
    expect(confirm).toBeDisabled();

    await page.user.click(within(dialog).getByRole("button", { name: "Increase return quantity for Linen Shirt" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Increase return quantity for Slim Jeans" }));
    // Only one pair of jeans was sold: the second press is not offered.
    expect(within(dialog).getByRole("button", { name: "Increase return quantity for Slim Jeans" })).toBeDisabled();
    expect(within(dialog).getByText(/Estimated refund/)).toHaveTextContent("65.00");

    await page.user.click(confirm);
    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/sales/812/returns")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/retail/sales/812/returns")[0]).toEqual({
      locationId: STORE.id,
      idempotencyKey: expect.stringMatching(/^retail-return/),
      items: [
        { saleItemId: 1, quantity: 1, restock: true },
        { saleItemId: 2, quantity: 1, restock: true },
      ],
      refundDestination: "original",
    });
    // Scope to the toast itself: Radix also mounts a short-lived screen-reader copy of its text.
    const toast = (await screen.findByText("Return completed")).closest("li");
    expect(toast).toHaveTextContent(/Reversed \/ refunded against original tenders: .*65\.00/);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("requires a reason before writing off damaged stock", async () => {
    const { page, dialog } = await openReturns();
    await findSale(page, dialog, "Linen");
    await page.user.click(await within(dialog).findByRole("button", { name: "Select" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Increase return quantity for Linen Shirt" }));
    await page.user.click(within(dialog).getAllByRole("checkbox", { name: "Restock" })[0]);
    expect(within(dialog).getByText("Damaged / not sellable")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm return" }));
    expect(await screen.findByText("Explain why damaged or non-sellable items are not restocked")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("refunds through a chosen cash account for a manager", async () => {
    const { page, dialog } = await openReturns({
      api: (api) =>
        api.post("/api/pos/retail/sales/:id/returns", { replayed: true, refundAmount: 25, sale: returnableSale() }),
    });
    await findSale(page, dialog, "Linen");
    await page.user.click(await within(dialog).findByRole("button", { name: "Select" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Increase return quantity for Linen Shirt" }));
    await page.user.click(within(dialog).getByRole("combobox", { name: "Refund destination" }));
    await page.user.click(await screen.findByRole("option", { name: /Refund from selected cash\/bank account/ }));
    expect(within(dialog).getByRole("button", { name: "Confirm return" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("combobox", { name: "Refund cash or bank account" }));
    await page.user.click(await screen.findByRole("option", { name: "Till Cash" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm return" }));
    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/sales/812/returns")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/retail/sales/812/returns")[0]).toMatchObject({
      refundDestination: "account",
      refundLedgerAccountId: 31,
    });
    expect(await screen.findByText("Return already recorded")).toBeInTheDocument();
  });

  it("keeps cashiers to original-tender refunds and restocking", async () => {
    const { page, dialog } = await openReturns({ role: "POS", company: { assignedLocationId: STORE.id } });
    await findSale(page, dialog, "Linen");
    await page.user.click(await within(dialog).findByRole("button", { name: "Select" }));
    expect(within(dialog).getAllByRole("checkbox", { name: "Restock" })[0]).toBeDisabled();
    await page.user.click(within(dialog).getByRole("combobox", { name: "Refund destination" }));
    expect(await screen.findByRole("option", { name: /Customer account credit/ })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(screen.getByRole("option", { name: /Refund from selected cash\/bank account/ })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
  });

  it("does not offer a fully returned sale", async () => {
    const sale = returnableSale();
    sale.items = sale.items.map((line) => ({ ...line, returnedQuantity: line.quantity }));
    const { page, dialog } = await openReturns({}, [sale]);
    await findSale(page, dialog, "Linen");
    expect(await within(dialog).findByRole("button", { name: "Select" })).toBeDisabled();
  });

  it("hands a selected sale to the exchange flow", async () => {
    const { page, dialog } = await openReturns();
    await findSale(page, dialog, "Linen");
    await page.user.click(await within(dialog).findByRole("button", { name: "Select" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Exchange" }));
    expect(await screen.findByRole("dialog", { name: /exchange/i })).toBeInTheDocument();
  });
});
