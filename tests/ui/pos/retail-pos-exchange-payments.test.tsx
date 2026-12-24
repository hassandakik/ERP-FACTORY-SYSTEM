/**
 * Money on a retail exchange: splitting the replacement's price over several
 * payments, undoing what the customer still owes before paying anything back,
 * and refunding through an account a manager chooses.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../pageHarness";
import { completedSale, JEANS, returnableSale } from "./retailPosFixtures";
import { openPos } from "./retailPosPage";

const exchanged = (balanceDue: number, replayed = false) => ({
  replayed,
  balanceDue,
  sale: completedSale({ id: 913 }),
});

/** Return one Linen Shirt (25) and take Slim Jeans (40). */
async function exchangeShirtForJeans(options: RenderPageOptions = {}, sale = returnableSale()) {
  const page = openPos({
    ...options,
    api: (api) => {
      api.get("/api/pos/retail/sales/search", [sale]);
      api.get("/api/pos/retail/barcodes/:code", JEANS);
      options.api?.(api);
    },
  });
  const open = await screen.findByTestId("retail-open-returns");
  await waitFor(() => expect(open).toBeEnabled());
  await page.user.click(open);
  const finder = await screen.findByRole("dialog", { name: "Return or exchange retail items" });
  await page.user.type(within(finder).getByRole("textbox", { name: "Find original retail sale" }), "Linen{Enter}");
  await page.user.click(within(finder).getByRole("button", { name: "Find sale" }));
  await page.user.click(await within(finder).findByRole("button", { name: "Select" }));
  await page.user.click(within(finder).getByRole("button", { name: "Exchange" }));
  const dialog = within(await screen.findByRole("dialog", { name: `Exchange · Sale #${sale.id}` }));
  await page.user.click(dialog.getByRole("button", { name: "Increase exchange return quantity for Linen Shirt" }));
  await page.user.type(dialog.getByPlaceholderText("Scan the replacement item"), `${JEANS.barcode}{Enter}`);
  const choose = async (index: number, name: RegExp | string) => {
    await page.user.click(dialog.getAllByRole("combobox", { name: "Payment account" })[index]);
    await page.user.click(await screen.findByRole("option", { name }));
  };
  const amount = async (index: number, value: string) => {
    const field = dialog.getAllByLabelText("Amount")[index];
    await page.user.clear(field);
    await page.user.type(field, value);
  };
  const complete = async () => {
    const button = dialog.getByRole("button", { name: "Complete exchange" });
    await waitFor(() => expect(button).toBeEnabled());
    await page.user.click(button);
  };
  const body = async () => {
    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/exchanges")).toHaveLength(1));
    return page.sent("POST", "/api/pos/retail/exchanges")[0];
  };
  await waitFor(() => expect(dialog.getByRole("button", { name: "Complete exchange" })).toBeEnabled());
  return { page, dialog, choose, amount, complete, body };
}

const total = (dialog: Awaited<ReturnType<typeof exchangeShirtForJeans>>["dialog"], label: string) =>
  within(dialog.getByLabelText("Payment totals")).getByText(label).parentElement;

describe("Retail exchange payments", () => {
  it("splits the replacement over cash and bank and gives change", async () => {
    const x = await exchangeShirtForJeans({ api: (api) => api.post("/api/pos/retail/exchanges", exchanged(15)) });
    await x.choose(0, "Till Cash");
    await x.page.user.click(x.dialog.getByRole("button", { name: "Split" }));
    expect(x.dialog.getAllByLabelText("Amount").map((f) => (f as HTMLInputElement).value)).toEqual(["20", "20"]);
    await x.choose(1, "Main Bank");
    await x.page.user.type(x.dialog.getByRole("textbox", { name: "Reference" }), "TX-9");

    await x.amount(0, "10");
    expect(total(x.dialog, "Remaining")).toHaveTextContent("10.00");
    await x.amount(1, "35");
    expect(total(x.dialog, "Over")).toHaveTextContent("5.00");
    await x.complete();
    expect(await screen.findByText(/payments must equal the server/i)).toBeInTheDocument();

    await x.amount(1, "30");
    const tendered = x.dialog.getByLabelText("Tendered");
    await x.page.user.clear(tendered);
    await x.page.user.type(tendered, "15");
    expect(x.dialog.getByText(/Change/)).toHaveTextContent("5.00");
    expect(total(x.dialog, "Collected")).toHaveTextContent("40.00");
    await x.complete();
    expect(await x.body()).toMatchObject({
      payments: [
        { method: "cash", amount: 10, tenderedAmount: 15, ledgerAccountId: 31 },
        { method: "bank", amount: 30, tenderedAmount: null, bankAccountId: 41, reference: "TX-9" },
      ],
    });
  });

  it("adds what is still unpaid as a new payment and removes one again", async () => {
    const x = await exchangeShirtForJeans();
    expect(x.dialog.getByRole("button", { name: "Remove payment 1" })).toBeDisabled();
    await x.amount(0, "25");
    await x.page.user.click(x.dialog.getByRole("button", { name: "Split" }));
    expect(x.dialog.getAllByLabelText("Amount")[1]).toHaveValue("15");
    await x.page.user.click(x.dialog.getByRole("button", { name: "Remove payment 2" }));
    expect(x.dialog.getAllByLabelText("Amount")).toHaveLength(1);
    expect(total(x.dialog, "Remaining")).toHaveTextContent("15.00");
  });

  it("clears what the customer owes first and can charge the new item to the account", async () => {
    const owed = returnableSale({
      customerId: 61,
      customerName: "Amina Diallo",
      payments: [
        {
          id: 1,
          method: "credit",
          paymentType: "payment",
          amount: 15,
          tenderedAmount: null,
          changeAmount: 0,
          reference: null,
          shiftId: null,
        },
      ],
    });
    const x = await exchangeShirtForJeans(
      { api: (api) => api.post("/api/pos/retail/exchanges", exchanged(-10)) },
      owed
    );
    // 25 comes back: 15 of it was never paid, so only 10 is money to hand out.
    expect(x.dialog.getByTestId("exchange-receivable-reversed")).toHaveTextContent("-15.00");
    expect(x.dialog.getByText("Paid back to original payments").parentElement).toHaveTextContent("-10.00");
    expect(x.dialog.getByTestId("exchange-balance")).toHaveTextContent("30.00");

    await x.choose(0, "Customer credit · Amina Diallo");
    expect(total(x.dialog, "On account")).toHaveTextContent("40.00");
    expect(x.dialog.getByText("Charged to customer account").parentElement).toHaveTextContent("40.00");
    expect(x.dialog.getByText("Refund to customer")).toBeInTheDocument();
    await x.complete();
    expect(await x.body()).toMatchObject({ payments: [{ method: "credit", amount: 40, tenderedAmount: null }] });
    expect((await screen.findByText("Exchange completed")).closest("li")).toHaveTextContent(/Refund .*10\.00/);
  });

  it("lets a manager keep a damaged item out of stock and refund from a bank", async () => {
    const x = await exchangeShirtForJeans({
      role: "Manager",
      api: (api) => api.post("/api/pos/retail/exchanges", exchanged(0, true)),
    });
    await x.choose(0, "Till Cash");
    await x.page.user.click(x.dialog.getAllByRole("checkbox", { name: "Restock" })[0]);
    await x.page.user.click(x.dialog.getByRole("combobox", { name: "Exchange refund account" }));
    await x.page.user.click(await screen.findByRole("option", { name: "Main Bank" }));
    await x.complete();
    expect(await screen.findByText(/Explain why a returned exchange item/)).toBeInTheDocument();
    expect(x.page.sent("POST", "/api/pos/retail/exchanges")).toEqual([]);

    await x.page.user.type(x.dialog.getByPlaceholderText(/damaged item reason/i), "Torn sleeve");
    await x.complete();
    expect(await x.body()).toMatchObject({
      returnItems: [{ saleItemId: 1, quantity: 1, restock: false }],
      refundDestination: "account",
      refundBankAccountId: 41,
      notes: "Torn sleeve",
    });
    const toast = (await screen.findByText("Exchange already recorded")).closest("li");
    expect(toast).toHaveTextContent("Even exchange");
  });

  it("keeps the exchange open when the server refuses it, and retries under the same key", async () => {
    const x = await exchangeShirtForJeans({
      api: (api) => api.post("/api/pos/retail/exchanges", respond(409, { message: "Shift is closed" })),
    });
    await x.choose(0, "Till Cash");
    await x.complete();
    expect(await screen.findByText("Exchange failed")).toBeInTheDocument();
    expect(screen.getByText("Shift is closed")).toBeInTheDocument();
    await x.complete();
    await waitFor(() => expect(x.page.sent("POST", "/api/pos/retail/exchanges")).toHaveLength(2));
    const [first, second] = x.page.sent("POST", "/api/pos/retail/exchanges");
    expect(second).toEqual(first);
    await x.page.user.click(x.dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("counts a second scan, takes returns back, and refuses an archived replacement", async () => {
    const x = await exchangeShirtForJeans();
    const field = x.dialog.getByPlaceholderText("Scan the replacement item");
    await x.page.user.type(field, `${JEANS.barcode}{Enter}`);
    await waitFor(() => expect(total(x.dialog, "Due")).toHaveTextContent("80.00"));
    await x.page.user.click(
      x.dialog.getByRole("button", { name: "Decrease exchange return quantity for Linen Shirt" })
    );
    expect(x.dialog.getByTestId("exchange-balance")).toHaveTextContent("80.00");

    x.page.api.get("/api/pos/retail/barcodes/:code", respond(409, { code: "ITEM_INACTIVE", item: JEANS }));
    await x.page.user.type(field, "1{Enter}");
    expect(await screen.findByText("This item is archived and cannot be sold")).toBeInTheDocument();
  });

  it("will not finish while the replacement cannot be priced", async () => {
    const priced = await exchangeShirtForJeans();
    priced.page.api.post("/api/pos/retail/cart-preview", respond(400, { message: "Pricing offline" }));
    await priced.page.user.type(
      priced.dialog.getByPlaceholderText("Scan the replacement item"),
      `${JEANS.barcode}{Enter}`
    );
    expect(await priced.dialog.findByText(/could not load replacement pricing/i)).toBeInTheDocument();
    expect(priced.dialog.getByRole("button", { name: "Complete exchange" })).toBeDisabled();
  });
});
