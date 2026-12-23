/** Factory POS on a computer: building the cart, deductions, credit, the receipt, and saving. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { pickOption } from "../pickers";
import { openPos, sale, SALE, scan, STOCK } from "./posWorld";

const qty = (index: number) => screen.getByTestId(`input-quantity-${index}`);
const price = (index: number) => screen.getByTestId(`input-unitPrice-${index}`);

describe("cart", () => {
  it("adds products by barcode, name, arrows and click, and never past the stock", async () => {
    const page = openPos();
    expect(await screen.findByTestId("pos-empty-state")).toBeInTheDocument();
    expect(screen.getByTestId("button-complete-sale")).toBeDisabled();
    await scan(page, "ab-123", "J11");
    expect(qty(0)).toHaveValue(2);
    await scan(page, "jeans");
    expect(await screen.findByText("Only 2 available")).toBeInTheDocument();
    expect(qty(0)).toHaveValue(2);
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent("90.00 kg");
    expect(screen.getByTestId("text-grand-total")).toHaveTextContent("$100.00");
    await page.user.type(
      screen.getByTestId("input-product-search"),
      "{ArrowDown}{ArrowDown}{ArrowUp}{ArrowDown}{Enter}"
    );
    expect(screen.getByTestId("input-quantity-1")).toHaveValue(1);
    await page.user.type(screen.getByTestId("input-product-search"), "zzz");
    expect(await screen.findByText("No products in stock")).toBeVisible();
    await page.user.type(screen.getByTestId("input-product-search"), "{Enter}{Escape}");
    fireEvent.mouseEnter(screen.getByTestId("card-product-12"));
    fireEvent.mouseDown(screen.getByTestId("card-product-11"));
    expect(qty(0)).toHaveValue(2);
  });

  it("edits a line within the stock, and removes lines", async () => {
    const page = openPos();
    await scan(page, "J11", "S12");
    fireEvent.change(qty(0), { target: { value: "5" } });
    expect(await screen.findByText("Only 2 available")).toBeInTheDocument();
    fireEvent.change(qty(0), { target: { value: "2" } });
    fireEvent.change(price(0), { target: { value: "45.5" } });
    fireEvent.change(price(1), { target: { value: "" } });
    expect(screen.getByTestId("text-grand-total")).toHaveTextContent("$91.00");
    await page.user.click(screen.getByTestId("button-delete-row-1"));
    await page.user.click(screen.getByTestId("button-delete-row-0"));
    expect(await screen.findByTestId("pos-empty-state")).toBeInTheDocument();
  });
});

describe("saving", () => {
  it("records a cash sale with deductions, then offers the receipt and reads the stock again", async () => {
    const page = openPos({ api: (api) => api.post(SALE, respond(409, { message: "Jeans A is sold out" })) });
    await scan(page, "J11", "J11");
    fireEvent.change(screen.getByTestId("input-sale-date"), { target: { value: "2026-06-14" } });
    await pickOption(page, "select-cash-account", "Main cash");
    await page.user.type(screen.getByTestId("input-customer-name"), "Walk-in");
    await page.user.type(screen.getByTestId("input-notes"), "Fragile");
    await page.user.click(screen.getByTestId("button-add-deduction"));
    await pickOption(page, "select-expense-account-0", "Transport");
    await page.user.type(screen.getByTestId("input-expense-amount-0"), "150");
    await page.user.click(screen.getByTestId("button-complete-sale"));
    expect(await screen.findByText("Deductions exceed sales total")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    fireEvent.change(screen.getByTestId("input-expense-amount-0"), { target: { value: "15" } });
    await page.user.type(screen.getByTestId("input-expense-description-0"), "Taxi");
    expect(screen.getByTestId("text-net-total")).toHaveTextContent("$85.00");
    await page.user.click(screen.getByTestId("button-complete-sale"));
    expect(await screen.findByText("Jeans A is sold out")).toBeInTheDocument();
    expect(qty(0)).toHaveValue(2);

    page.api.post(SALE, respond(201, sale({ customerName: "Walk-in" })));
    const reads = page.api.callsTo("GET", STOCK).length;
    await page.user.click(screen.getByTestId("button-complete-sale"));
    const dialog = await screen.findByRole("alertdialog", { name: "Print Invoice" });
    expect(page.sent("POST", SALE).at(-1)).toEqual({
      locationId: 5,
      customerName: "Walk-in",
      customerId: null,
      paymentType: "CASH",
      depositAmount: "0",
      notes: "Fragile",
      txDate: "2026-06-14",
      currencyCode: "USD",
      cashAccountId: 4,
      items: [{ productId: 11, productName: "Jeans A", articleCode: "J-11", quantity: 2, unitPrice: "50" }],
      expenses: [{ accountId: "61", description: "Taxi", amount: "15" }],
    });
    for (const text of ["#FPS-9", "Walk-in", "Jeans A (J-11)", "NET CASH RECEIVED:$\u00a085", "Fragile"])
      expect(dialog).toHaveTextContent(text.replace("\u00a0", " "));
    // The next sale must start from the stock that is left.
    await waitFor(() => expect(page.api.callsTo("GET", STOCK).length).toBeGreaterThan(reads));
    await page.user.click(screen.getByTestId("button-cancel-print"));
    expect(await screen.findByTestId("pos-empty-state")).toBeInTheDocument();
    expect(screen.getByTestId("input-customer-name")).toHaveValue("");
  });

  it("needs a customer for a credit sale and shows the balance after it", async () => {
    const page = openPos({ api: (api) => api.post(SALE, respond(201, sale({ paymentType: "CREDIT" }))) });
    await scan(page, "J11");
    await page.user.click(screen.getByTestId("button-payment-type-credit"));
    await page.user.click(screen.getByTestId("button-complete-sale"));
    expect(await screen.findByText("Select a customer for credit sale")).toBeInTheDocument();
    await pickOption(page, "select-credit-customer", "Acme Ltd");
    const summary = within(screen.getByTestId("credit-sale-summary"));
    expect(summary.getByText("Previous balance").parentElement).toHaveTextContent("Cr $30.00");
    expect(screen.getByTestId("text-balance-after-sale")).toHaveTextContent("Dr $20.00");
    await page.user.click(screen.getByTestId("button-complete-sale"));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("*** CREDIT SALE ***");
    expect(page.sent("POST", SALE)[0]).toMatchObject({
      paymentType: "CREDIT",
      customerId: 7,
      customerName: "Acme Ltd",
    });
  });

  it("forgets the credit customer when switched back to cash, and prices in another currency", async () => {
    const page = openPos({ api: (api) => api.post(SALE, respond(201, sale({ currencyCode: "EUR" }))) });
    await scan(page, "J11", "S12");
    await page.user.click(screen.getByTestId("button-payment-type-credit"));
    await pickOption(page, "select-credit-customer", "Customer #8");
    await page.user.click(screen.getByTestId("button-payment-type-cash"));
    await pickOption(page, "select-currency", "EUR");
    expect(screen.getByTestId("text-grand-total")).toHaveTextContent("EUR 50.00");
    await page.user.click(screen.getByTestId("button-add-deduction"));
    await page.user.click(screen.getByTestId("button-remove-expense-0"));
    await page.user.click(screen.getByTestId("button-complete-sale"));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("TOTAL PAID:EUR 50");
    expect(page.sent("POST", SALE)[0]).toMatchObject({ currencyCode: "EUR", customerId: null, cashAccountId: null });
  });

  it("says when the cash accounts cannot be read", async () => {
    const page = openPos({
      api: (api) => api.get("/api/factory/pos/account-options", respond(500, { message: "Busy" })),
    });
    await waitFor(() => expect(screen.getByTestId("select-cash-account")).toBeEnabled());
    await page.user.click(screen.getByTestId("select-cash-account"));
    expect(await screen.findByText("Unable to load cash accounts. Please refresh.")).toBeVisible();
  });
});
