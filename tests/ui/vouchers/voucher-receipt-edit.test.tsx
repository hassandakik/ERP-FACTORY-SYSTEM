/**
 * Receipt vouchers, editing a saved voucher, the Create Only boundary and a
 * voucher entered in the company's second currency.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import { CASH, RENT, SALES, chooseSourceAccount, fillEntry, openVouchers, saveVoucher } from "./voucherPaymentPage";

const savedPayment = {
  id: 88,
  voucherType: "Payment",
  voucherDate: "2026-11-20",
  description: "Rent November",
  optional: false,
  currency: "USD",
  exchangeRate: null,
  effectiveDate: null,
  editVersion: "version-88-loaded",
  entries: [
    { ledgerAccountId: CASH.id, debitAmount: "0", creditAmount: "120.50", narration: "" },
    { ledgerAccountId: RENT.id, debitAmount: "120.50", creditAmount: "0", narration: "November" },
  ],
};

function openEdit(extra: Parameters<typeof openVouchers>[0] = {}) {
  return openVouchers({
    ...extra,
    search: "?edit=88",
    api: (api) => {
      api.get("/api/vouchers/88", savedPayment);
      extra.api?.(api);
    },
  });
}

describe("Receipt voucher", () => {
  it("posts a receipt into cash with the exact request", async () => {
    const page = openVouchers({ api: (api) => api.post("/api/vouchers/payment-receipt", { id: 90 }) });
    await page.user.click(await screen.findByTestId("tab-receipt"));
    await chooseSourceAccount(page, "Main", "input-receive-in");
    await fillEntry(page, 0, "Sales", "300");
    await page.user.type(screen.getByTestId("input-narration-0"), "Counter sales");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("$ 300");
    await saveVoucher(page);

    await waitFor(() => expect(page.sent("POST", "/api/vouchers/payment-receipt")).toHaveLength(1));
    expect(page.sent("POST", "/api/vouchers/payment-receipt")[0]).toMatchObject({
      voucherType: "Receipt",
      paymentAccountType: "ledger",
      paymentAccountId: CASH.id,
      entries: [
        {
          accountType: "ledger",
          accountId: SALES.id,
          accountName: SALES.name,
          amount: "300",
          narration: "Counter sales",
        },
      ],
      notes: "Receipt (Main Cash)",
      currency: "USD",
    });
    expect(await screen.findByText("Receipt voucher created successfully")).toBeInTheDocument();
  });
});

describe("Editing a saved voucher", () => {
  it("loads the saved payment into the form", async () => {
    openEdit();
    await waitFor(() => expect(screen.getByTestId("input-account-0")).toHaveValue(RENT.name));
    expect(screen.getByTestId("input-amount-0")).toHaveValue("120.50");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("$ 120.50");
  });

  it("sends the changed amount as an update to that voucher", async () => {
    const page = openEdit({ api: (api) => api.patch("/api/vouchers/:id/payment-receipt", { id: 88 }) });
    // Loading the saved voucher replaces the entry rows, so look the field up afterwards.
    await waitFor(() => expect(screen.getByTestId("input-amount-0")).toHaveValue("120.50"));
    const amount = screen.getByTestId("input-amount-0");
    await page.user.clear(amount);
    await page.user.type(amount, "150");
    await saveVoucher(page);

    await waitFor(() => expect(page.sent("PATCH", "/api/vouchers/88/payment-receipt")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/88/payment-receipt")[0]).toMatchObject({
      voucherType: "Payment",
      voucherDate: "2026-11-20",
      paymentAccountId: CASH.id,
      entries: [expect.objectContaining({ accountId: RENT.id, amount: "150", narration: "November" })],
      notes: "Rent November",
    });
    expect(page.sent("POST", "/api/vouchers/payment-receipt")).toEqual([]);
  });

  it("sends the version it loaded and explains a save refused as stale", async () => {
    const stale = {
      code: "STALE_DOCUMENT",
      message: "Someone else saved this document after you opened it.",
    };
    const page = openEdit({ api: (api) => api.patch("/api/vouchers/:id/payment-receipt", respond(409, stale)) });
    await waitFor(() => expect(screen.getByTestId("input-amount-0")).toHaveValue("120.50"));
    await saveVoucher(page);

    await waitFor(() => expect(page.sent("PATCH", "/api/vouchers/88/payment-receipt")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/88/payment-receipt")[0]).toMatchObject({
      expectedVersion: "version-88-loaded",
    });
    expect(
      await screen.findByText(
        "Someone else saved this document after you opened it. Reload it to see their changes, then make your edit again."
      )
    ).toBeInTheDocument();
  });

  it("does not let a Create Only user change a saved voucher", async () => {
    const page = openEdit({ role: "Create Only" });
    // Loading the saved voucher replaces the entry rows, so look the field up afterwards.
    await waitFor(() => expect(screen.getByTestId("input-amount-0")).toHaveValue("120.50"));
    const amount = screen.getByTestId("input-amount-0");
    await page.user.clear(amount);
    await page.user.type(amount, "150");
    await saveVoucher(page);
    expect(await screen.findByText(/not available to Create Only users/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("reports a voucher that no longer exists", async () => {
    const page = openEdit({ api: (api) => api.get("/api/vouchers/88", respond(404, { message: "Not found" })) });
    await waitFor(() => expect(page.api.callsTo("GET", "/api/vouchers/88")).toHaveLength(1));
    expect(screen.getByTestId("input-account-0")).toHaveValue("");
    expect(page.writes()).toEqual([]);
  });
});

describe("Voucher in the company's second currency", () => {
  it("posts amounts entered in CFA with the company rate", async () => {
    const page = openVouchers({
      currency: { base: "USD", display: "CFA", rate: 600, selected: "CFA" },
      api: (api) => api.post("/api/vouchers/payment-receipt", { id: 91 }),
    });
    await chooseSourceAccount(page, "Main");
    await fillEntry(page, 0, "Rent", "60000");
    // The amount stays in CFA; the server converts it once, at the rate sent with it.
    await page.user.tab();
    expect(screen.getByTestId("input-amount-0")).toHaveValue("60000");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("CFA 60,000");
    await waitFor(() => expect(screen.getByTestId("input-account-1")).toHaveFocus());
    await saveVoucher(page);
    await waitFor(() => expect(page.sent("POST", "/api/vouchers/payment-receipt")).toHaveLength(1));
    expect(page.sent("POST", "/api/vouchers/payment-receipt")[0]).toMatchObject({
      entries: [expect.objectContaining({ accountId: RENT.id, amount: "60000" })],
      currency: "CFA",
      exchangeRate: "600",
    });
  });
});
