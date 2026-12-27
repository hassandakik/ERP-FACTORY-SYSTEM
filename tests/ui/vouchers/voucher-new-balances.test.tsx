/** The balances beside voucher lines: what an account will hold once the voucher is saved. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { fill } from "../pageControls";
import * as journal from "./voucherJournalPage";
import * as payment from "./voucherPaymentPage";

const { CASH, RENT } = journal;
const SIDEBAR = "/api/accounts/voucher-sidebar";
const EMPLOYEE = { id: 5, code: "E5", firstName: "Ann", lastName: "Lee" };

const saved = (optional: boolean) => ({
  id: 55,
  voucherNumber: "JV-55",
  voucherType: "Journal",
  voucherDate: "2026-11-20",
  currency: "USD",
  description: "",
  optional,
  effectiveDate: null,
  editVersion: "v1",
  entries: [
    { ledgerAccountId: RENT.id, debitAmount: "75.00", creditAmount: "0", narration: "" },
    { ledgerAccountId: CASH.id, debitAmount: "0", creditAmount: "75.00", narration: "" },
  ],
});

const balances = [
  { id: CASH.id, type: "ledger", name: CASH.name, code: "", balance: 425 },
  { id: RENT.id, type: "ledger", name: RENT.name, code: "", balance: 75 },
  { id: EMPLOYEE.id, type: "employee", name: "Ann Lee", code: "E5", balance: -60 },
];

const card = (line: number) => within(screen.getByTestId(`journal-entry-card-${line}`));
const newBalance = (line: number) => card(line).getByText(/New Bal/);

function editJournal(optional: boolean) {
  return journal.openVouchers("journal", {
    edit: 55,
    api: (api) => {
      api.get("/api/vouchers/:id", saved(optional));
      api.get(SIDEBAR, balances);
    },
  });
}

describe("Journal balances", () => {
  it("does not count a saved journal twice when it is edited", async () => {
    editJournal(false);
    await waitFor(() => expect(screen.getByTestId("input-journal-account-1")).toHaveValue(CASH.name));
    await waitFor(() => expect(newBalance(1)).toHaveTextContent("$ 425 Dr"));
    expect(newBalance(0)).toHaveTextContent("$ 75 Dr");
    fill("input-journal-amount-mobile-1", "100");
    fireEvent.blur(screen.getByTestId("input-journal-amount-mobile-1"));
    await waitFor(() => expect(newBalance(1)).toHaveTextContent("$ 400 Dr"));
  });

  it("adds the whole amount for an optional journal, which has posted nothing", async () => {
    editJournal(true);
    await waitFor(() => expect(screen.getByTestId("input-journal-account-1")).toHaveValue(CASH.name));
    await waitFor(() => expect(newBalance(1)).toHaveTextContent("$ 350 Dr"));
  });

  it("adds up every line on the same account", async () => {
    const page = journal.openVouchers("journal", { api: (api) => api.get(SIDEBAR, balances) });
    await journal.pickAccount(page, 0, CASH.name);
    await journal.setAmount(page, 0, "10");
    await page.user.click(screen.getByTestId("button-journal-add-row"));
    await journal.pickAccount(page, 1, CASH.name);
    await journal.setAmount(page, 1, "5");
    await waitFor(() => expect(newBalance(0)).toHaveTextContent("$ 440 Dr"));
    expect(newBalance(1)).toHaveTextContent("$ 440 Dr");
  });

  it("shows an employee's balance with its side, and no figure for an account without one", async () => {
    const page = journal.openVouchers("journal", {
      api: (api) => {
        api.get("/api/employees", [EMPLOYEE]);
        api.get(SIDEBAR, balances);
      },
    });
    await page.user.click(await screen.findByTestId("input-journal-account-0"));
    const option = async (name: RegExp) =>
      (await screen.findAllByTestId(/^journal-account-option-/)).find((row) => name.test(row.textContent ?? ""));
    await waitFor(async () => expect(await option(/^Ann Lee/)).toHaveTextContent("$ 60 Cr"));
    expect(await option(/^Sales Revenue/)).toHaveTextContent("—");
    await journal.pickAccount(page, 0, "Ann Lee");
    await journal.setAmount(page, 0, "20");
    await waitFor(() => expect(newBalance(0)).toHaveTextContent("$ 40 Cr"));
  });
});

describe("Payment balances", () => {
  const openPayment = (optional: boolean) =>
    payment.openVouchers({
      search: "?edit=88",
      api: (api) => {
        api.get("/api/vouchers/88", {
          ...saved(optional),
          id: 88,
          voucherType: "Payment",
          totalAmount: "75.00",
          entries: [
            { ledgerAccountId: payment.CASH.id, debitAmount: "0", creditAmount: "75.00", narration: "" },
            { ledgerAccountId: payment.RENT.id, debitAmount: "75.00", creditAmount: "0", narration: "" },
          ],
        });
        api.get(SIDEBAR, [
          { id: payment.CASH.id, type: "ledger", name: payment.CASH.name, code: "", balance: 425 },
          { id: payment.RENT.id, type: "ledger", name: payment.RENT.name, code: "", balance: 75 },
        ]);
      },
    });
  const rentRow = async () =>
    (await screen.findAllByTestId(/^account-\d+$/)).find((row) => /Office Rent/.test(row.textContent ?? ""));

  it("leaves balances alone until a saved payment is changed", async () => {
    const page = openPayment(false);
    await waitFor(() => expect(screen.getByTestId("input-amount-0")).toHaveValue("75.00"));
    await waitFor(() => expect(screen.getByTestId("card-selected-source")).toHaveTextContent(/425.*→.*425/));
    await waitFor(async () => expect(await rentRow()).toHaveTextContent(/^Office Rent\$ 75$/));
    await page.user.clear(screen.getByTestId("input-amount-0"));
    await page.user.type(screen.getByTestId("input-amount-0"), "100");
    await waitFor(() => expect(screen.getByTestId("card-selected-source")).toHaveTextContent(/425.*→.*400/));
    expect(await rentRow()).toHaveTextContent(/^Office Rent\$ 75\$ 100$/);
  });

  it("takes nothing back for an optional payment", async () => {
    openPayment(true);
    await waitFor(() => expect(screen.getByTestId("card-selected-source")).toHaveTextContent(/425.*→.*350/));
  });
});
