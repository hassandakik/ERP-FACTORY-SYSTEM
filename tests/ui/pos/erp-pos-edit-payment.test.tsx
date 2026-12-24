/**
 * Editing a saved ERP POS sale keeps how it was settled: the account is read back
 * from the sale's own debit entry. A sale from a locked period is corrected in the
 * current one instead, after the cashier agrees.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { CASH_LEDGER, BANK, CUSTOMER, openErpPos, SHOP } from "./erpPosPage";

const LINE = {
  id: 71,
  stockItemId: 1,
  stockItemName: "Rice 25kg",
  stockItemCode: "C1",
  quantity: "2",
  sellingPrice: "30.000000",
};
const debit = (entry: Record<string, unknown>) => ({ debitAmount: "60.00", creditAmount: "0", ...entry });

function openSale(sale: Record<string, unknown>, viewEntries: unknown[] = []) {
  return openErpPos({
    editVoucherId: "19",
    confirmHost: true,
    api: (api) => {
      api.get("/api/vouchers/19", {
        id: 19,
        currency: "USD",
        exchangeRate: null,
        locationId: SHOP.id,
        voucherDate: "2026-06-10",
        voucherNumber: "SV-19",
        description: "Original sale",
        isCreditSale: false,
        salesItems: [LINE],
        ...sale,
      });
      api.get("/api/vouchers/19/view-entries", viewEntries);
      api.put("/api/vouchers/:id/sales", { voucher: { id: 19, voucherNumber: "SV-19" } });
    },
  });
}

async function update(page: ReturnType<typeof openErpPos>) {
  await waitFor(() => expect(screen.getByRole("spinbutton", { name: "Qty, line 1" })).toHaveValue(2));
  await waitFor(() => expect(screen.getByTestId("button-save-sale")).toBeEnabled());
  await page.user.click(screen.getByTestId("button-save-sale"));
}

async function sentUpdate(page: ReturnType<typeof openErpPos>) {
  await update(page);
  await waitFor(() => expect(page.sent("PUT", "/api/vouchers/19/sales")).toHaveLength(1));
  return page.sent("PUT", "/api/vouchers/19/sales")[0];
}

describe("ERP POS edit settlement", () => {
  it.each([
    ["a bank account", { bankAccountId: BANK.id }, { paymentAccountType: "bank", paymentAccountId: BANK.id }],
    ["a cash account", { ledgerAccountId: 31 }, { paymentAccountType: "cash", paymentAccountId: CASH_LEDGER.id }],
    ["a customer", { ledgerAccountId: 61 }, { paymentAccountType: "credit", paymentAccountId: 61, isCreditSale: true }],
    [
      "a customer who is no longer listed",
      { ledgerAccountId: 77, narration: "Credit Sale - Old Customer" },
      { paymentAccountType: "credit", paymentAccountId: 77, isCreditSale: true },
    ],
    [
      "a cash account that is no longer listed",
      { ledgerAccountId: 78, narration: "Cash Sale" },
      { paymentAccountType: "cash", paymentAccountId: 78, isCreditSale: false },
    ],
  ])("keeps a sale settled to %s", async (_name, entry, expected) => {
    const page = openSale({ entries: [{ debitAmount: "0", creditAmount: "60.00" }, debit(entry)] });
    await screen.findByRole("spinbutton", { name: "Qty, line 1" });
    await waitFor(() => expect(page.api.callsTo("GET", "/api/ledger-accounts").length).toBeGreaterThan(0));
    expect(await sentUpdate(page)).toMatchObject(expected);
  });

  it("reads the lines from the sale's entries when the voucher has none of its own", async () => {
    const page = openSale({ salesItems: [], entries: [debit({ ledgerAccountId: CASH_LEDGER.id })] }, [
      { id: 90, isStockItem: false, accountName: "Shop Cash" },
      { id: 71, stockItemId: 1, accountName: "Rice 25kg", accountCode: "C1", quantity: "2", creditAmount: "60" },
      { id: 72, stockItemId: 2, stockItemName: "Sugar 50kg", stockItemCode: "C2", quantity: "1", rate: "55" },
    ]);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Item, line 2" })).toHaveValue("Sugar 50kg"));
    expect(screen.getByRole("combobox", { name: "Item, line 1" })).toHaveValue("Rice 25kg");
    expect(screen.getByRole("spinbutton", { name: "Rate, line 2" })).toHaveValue(55);
    expect(page.writes()).toEqual([]);
  });

  it("closes the dialog of an updated sale onto the daybook, without a New Sale button", async () => {
    const page = openSale({ entries: [debit({ ledgerAccountId: CASH_LEDGER.id })] });
    await update(page);
    const dialog = await screen.findByRole("alertdialog", { name: "Print Invoice" });
    expect(within(dialog).queryByTestId("button-new-sale-print")).toBeNull();
    await page.user.click(within(dialog).getByTestId("button-cancel-print"));
    expect(page.path()).toBe("/pos-daybook");
  });
});

describe("ERP POS edit of a locked period", () => {
  const correction = (overrides: Record<string, unknown> = {}) => ({
    closedPosPriceCorrection: {
      revision: 4,
      total: "60.00",
      cancelled: false,
      closedThrough: "2026-05-31",
      isCreditSale: false,
      payment: { ledgerAccountId: CASH_LEDGER.id },
      lines: [{ ...LINE, totalSales: "60.00", totalCost: "20.00", valueMoved: "20.00" }],
      ...overrides,
    },
  });

  it("asks first, then posts the correction at the reviewed revision", async () => {
    const page = openSale(correction());
    page.api.put("/api/vouchers/:id/sales", {
      closedPeriodCorrection: true,
      message: "Correction posted.",
      correctionAmount: "0.00",
    });
    await update(page);
    const question = await screen.findByRole("alertdialog", { name: "Post correction in the current period" });
    expect(question).toHaveTextContent("locked through 2026-05-31");
    await page.user.click(within(question).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(page.writes()).toEqual([]);

    await page.user.click(screen.getByTestId("button-save-sale"));
    const again = await screen.findByRole("alertdialog", { name: "Post correction in the current period" });
    await page.user.click(within(again).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(page.sent("PUT", "/api/vouchers/19/sales")).toHaveLength(1));
    expect(page.sent("PUT", "/api/vouchers/19/sales")[0]).toMatchObject({
      closedPeriodCorrectionRevision: 4,
      paymentAccountType: "cash",
      paymentAccountId: CASH_LEDGER.id,
    });
    // It is a voucher of its own, not a new receipt to print.
    await waitFor(() => expect(page.path()).toBe("/vouchers"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it.each([
    ["bank", { payment: { bankAccountId: BANK.id } }, { paymentAccountType: "bank", paymentAccountId: BANK.id }],
    [
      "customer",
      { isCreditSale: true, payment: { customerId: CUSTOMER.id } },
      { paymentAccountType: "credit", paymentAccountId: CUSTOMER.id, isCreditSale: true },
    ],
  ])("keeps the reviewed %s payment", async (_name, overrides, expected) => {
    const page = openSale(correction(overrides));
    await update(page);
    const question = await screen.findByRole("alertdialog", { name: "Post correction in the current period" });
    await page.user.click(within(question).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(page.sent("PUT", "/api/vouchers/19/sales")).toHaveLength(1));
    expect(page.sent("PUT", "/api/vouchers/19/sales")[0]).toMatchObject(expected);
  });

  it("does not offer to update a sale that was already cancelled", async () => {
    const page = openSale(correction({ cancelled: true, lines: [], total: "0.00" }));
    expect(await screen.findAllByDisplayValue("Original sale")).not.toHaveLength(0);
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });
});
