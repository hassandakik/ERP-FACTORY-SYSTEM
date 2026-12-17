/**
 * Payment vouchers on the Vouchers page: the account lists load, entries add up
 * on screen, and Save posts the exact payment, or explains why it cannot.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import { CASH, RENT, SALES, chooseSourceAccount, fillEntry, openVouchers, saveVoucher } from "./voucherPaymentPage";

const created = { id: 77, voucherNumber: "PV-77" };

describe("Payment voucher", () => {
  it("opens on the payment tab with the company's accounts to pick from", async () => {
    const page = openVouchers();
    expect(await screen.findByRole("button", { name: /Office Rent/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Atlas Traders/ })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Pay from...")).toBeInTheDocument();
    expect(screen.getByTestId("button-save-voucher")).toBeDisabled();
    expect(page.api.callsTo("GET", "/api/accounts/voucher-sidebar")).toHaveLength(1);
  });

  it("says when the company has no accounts to post to yet", async () => {
    const page = openVouchers({ api: (api) => api.get("/api/accounts/voucher-sidebar", []) });
    expect(await screen.findByText("No accounts found")).toBeInTheDocument();
    expect(screen.getByTestId("button-create-new-account")).toBeEnabled();
    expect(page.writes()).toEqual([]);
  });

  it("offers a retry when account data cannot load", async () => {
    const page = openVouchers({ api: (api) => api.get("/api/bank-accounts", respond(500, { message: "down" })) });
    expect(await screen.findByText("Voucher accounts unavailable")).toBeInTheDocument();
    page.api.get("/api/bank-accounts", []);
    await page.user.click(screen.getByRole("button", { name: "Retry account data" }));
    await waitFor(() => expect(screen.queryByText("Voucher accounts unavailable")).toBeNull());
    expect(page.api.callsTo("GET", "/api/bank-accounts")).toHaveLength(2);
  });

  it("totals the entries on screen", async () => {
    const page = openVouchers();
    await chooseSourceAccount(page, "Main");
    await fillEntry(page, 0, "Rent", "120.50");
    await page.user.click(screen.getByTestId("button-add-row"));
    await fillEntry(page, 1, "Sales", "79.50");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("$ 200");
    expect(screen.getByTestId("text-hero-total")).toHaveTextContent("$ 200");
  });

  it("posts the payment with the exact request", async () => {
    const page = openVouchers({ api: (api) => api.post("/api/vouchers/payment-receipt", created) });
    await chooseSourceAccount(page, "Main");
    await fillEntry(page, 0, "Rent", "120.50");
    await saveVoucher(page);

    await waitFor(() => expect(page.sent("POST", "/api/vouchers/payment-receipt")).toHaveLength(1));
    expect(page.sent("POST", "/api/vouchers/payment-receipt")[0]).toEqual({
      voucherType: "Payment",
      voucherDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      paymentAccountType: "ledger",
      paymentAccountId: CASH.id,
      paymentAccountName: CASH.name,
      paymentAccountNarration: "",
      entries: [{ accountType: "ledger", accountId: RENT.id, accountName: RENT.name, amount: "120.50" }],
      notes: "Payment (Main Cash)",
      optional: false,
      currency: "USD",
      effectiveDate: null,
      clientRequestId: expect.any(String),
    });
    expect(await screen.findByText("Payment voucher created successfully")).toBeInTheDocument();
  });

  it("saves after Tab opened a blank line, without that line", async () => {
    const page = openVouchers({ api: (api) => api.post("/api/vouchers/payment-receipt", created) });
    await chooseSourceAccount(page, "Main");
    await fillEntry(page, 0, "Rent", "120.50");
    // Tab from the last amount opens a new, empty line for the next account.
    await page.user.tab();
    // The page moves focus to the new line's account; let it land, as it would between keystrokes.
    await waitFor(() => expect(screen.getByTestId("input-account-1")).toHaveFocus());
    await saveVoucher(page);
    await waitFor(() => expect(page.sent("POST", "/api/vouchers/payment-receipt")).toHaveLength(1));
    const [body] = page.sent("POST", "/api/vouchers/payment-receipt") as Array<{ entries: unknown[] }>;
    expect(body.entries).toEqual([
      { accountType: "ledger", accountId: RENT.id, accountName: RENT.name, amount: "120.50" },
    ]);
    expect(screen.queryByText("Amount required")).toBeNull();
  });

  it("refuses to post entries without an amount and sends nothing", async () => {
    const page = openVouchers();
    await chooseSourceAccount(page, "Main");
    const input = screen.getByTestId("input-account-0");
    await page.user.click(input);
    await page.user.type(input, "Rent{Enter}");
    expect(screen.getByTestId("button-save-voucher")).toBeDisabled();
    await saveVoucher(page);
    // The intercompany matching preview is a read-only POST keyed on the chosen accounts.
    const preview = "/api/intercompany-container-trading/payments/voucher-preview";
    expect(page.writes().filter((write) => write.path !== preview)).toEqual([]);
  });

  it("reports a rejected payment and keeps the entries", async () => {
    const page = openVouchers({
      api: (api) => api.post("/api/vouchers/payment-receipt", respond(422, { message: "Accounting period is closed" })),
    });
    await chooseSourceAccount(page, "Main");
    await fillEntry(page, 0, "Sales", "45");
    await saveVoucher(page);
    expect(await screen.findByText("Accounting period is closed")).toBeInTheDocument();
    expect(screen.getByTestId("input-account-0")).toHaveValue(SALES.name);
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("$ 45");
  });
});
