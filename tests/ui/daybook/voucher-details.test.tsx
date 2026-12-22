/**
 * Daybook voucher details: what the dialog shows for each voucher type —
 * which side of a payment/receipt is listed, the account balances beside it,
 * the debit/credit totals of a journal, and the multi-currency sub-amounts.
 */
import { GC_CHARGE_VIEW_BASE, GC_OFFLOAD_VIEW_BASE } from "@shared/goldenCoastDaybookIds";
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import Daybook from "@/pages/daybook/Daybook";
import { ADMIN, daybookApi, entry, ledgerBalances, page, voucher } from "./daybookFixtures";

async function openDetails(
  v: ReturnType<typeof voucher>,
  entries: unknown[],
  balances: Record<number, string> = {},
  company?: { code: string }
) {
  const view = renderPage(<Daybook user={ADMIN} />, {
    route: "/daybook",
    company,
    api: daybookApi(page([v]), (api) => {
      api.get("/api/vouchers/:id/view-entries", { entries });
      defined(ledgerBalances(balances), "ledgerBalances(balances)")(api);
    }),
  });
  await view.user.click(await screen.findByTitle("View detail"));
  const dialog = await screen.findByRole("dialog", { name: "Voucher Details" });
  return { view, dialog };
}

const rowOf = (dialog: HTMLElement, text: string) =>
  defined(within(dialog).getByText(text).closest("tr"), "...dialog).getByText(text).closest('tr')");

describe("Daybook voucher details", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("uses the source book balances for a read-only Golden Coast payment and opens its offload", async () => {
    const id = GC_CHARGE_VIEW_BASE + 7;
    const offload = -(GC_OFFLOAD_VIEW_BASE + 4);
    const charge = voucher(id, "Payment", "120.50", {
      sourceModule: "GC_OFFLOAD_CHARGE_VIEW",
      gcOffloadViewId: offload,
      gcSourceVoucherNumber: "GC-004",
    });
    const view = renderPage(<Daybook user={ADMIN} />, {
      route: "/daybook",
      api: daybookApi(page([charge]), (api) => {
        api.get(`/api/offloads/${-id}`, {
          entries: [
            entry(11, "Duties", "120.50", "0", { ledgerAccountId: 4, bookBalance: "240.50" }),
            entry(12, "Cash Till", "0", "120.50", { ledgerAccountId: 2, bookBalance: "1879.50" }),
          ],
        });
      }),
    });
    await view.user.click(await screen.findByTitle("View detail"));
    const dialog = within(await screen.findByRole("dialog", { name: "Voucher Details" }));
    expect(await dialog.findByText("$ 1,879.50")).toBeInTheDocument();
    expect(await dialog.findByText("Balance: $ 240.50")).toBeInTheDocument();
    expect(dialog.getByText(/GC-004.*read-only/)).toBeInTheDocument();
    expect(view.api.callsTo("GET", "/api/accounts/ledger/:id/balance")).toEqual([]);
    await view.user.click(dialog.getByRole("button", { name: "Open Offload" }));
    expect(view.path()).toBe(`/offloads/${offload}`);
    expect(view.writes()).toEqual([]);
  });

  it("shows a payment's paying account and balance, and lists only what was paid for", async () => {
    const { view, dialog } = await openDetails(
      voucher(1, "Payment", "120.50", { description: "December rent" }),
      [
        entry(11, "Office Rent", "120.50", "0", {
          ledgerAccountId: 4,
          narration: "Rent for December",
          transactionCurrency: "CFA",
          transactionDebitAmount: "72300",
          transactionCreditAmount: "0",
        }),
        entry(12, "Cash Till", "0", "120.50", { ledgerAccountId: 2 }),
      ],
      { 2: "1879.50", 4: "240.50" }
    );
    expect(await within(dialog).findByText("$ 1,879.50")).toBeInTheDocument();
    expect(within(dialog).getByText("Paid from").parentElement).toHaveTextContent("Cash Till");
    expect(within(dialog).getByRole("columnheader", { name: "Amount" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("columnheader", { name: "Debit" })).toBeNull();

    const rent = rowOf(dialog, "Office Rent");
    expect(rent).toHaveTextContent("$ 120.50");
    expect(rent).toHaveTextContent("CFA 72,300");
    expect(rent).toHaveTextContent("Rent for December");
    expect(await within(rent).findByText("Balance: $ 240.50")).toBeInTheDocument();
    // The credit (cash) side is the banner, not a line.
    expect(within(dialog).getAllByText("Cash Till")).toHaveLength(1);
    expect(rowOf(dialog, "Total")).toHaveTextContent("$ 120.50");
    expect(
      view.api
        .callsTo("GET", "/api/accounts/ledger/:id/balance")
        .map((c) => c.path)
        .sort()
    ).toEqual(["/api/accounts/ledger/2/balance", "/api/accounts/ledger/4/balance"]);
    expect(view.writes()).toEqual([]);
  });

  it("shows a receipt's receiving account and lists only who paid", async () => {
    const { dialog } = await openDetails(voucher(2, "Receipt", "450.00"), [
      entry(21, "Ecobank USD", "450.00", "0", { bankAccountId: 7 }),
      entry(22, "Diallo Trading", "0", "300.00", { customerId: 9 }),
      entry(23, "Sow & Fils", "0", "150.00", { customerId: 10 }),
    ]);
    expect(within(dialog).getByText("Received into").parentElement).toHaveTextContent("Ecobank USD");
    expect(rowOf(dialog, "Diallo Trading")).toHaveTextContent("$ 300");
    expect(rowOf(dialog, "Sow & Fils")).toHaveTextContent("$ 150");
    expect(within(dialog).getAllByText("Ecobank USD")).toHaveLength(1);
    expect(rowOf(dialog, "Total")).toHaveTextContent("$ 450");
  });

  it("shows a journal's debits and credits side by side with both totals", async () => {
    const { dialog } = await openDetails(
      voucher(3, "Journal", "300.00"),
      [
        entry(31, "Payroll Clearing", "300.00", "0", { ledgerAccountId: 8, narration: "November wages" }),
        entry(32, "Wages Payable", "0", "200.00", { ledgerAccountId: 9 }),
        entry(33, "PAYE Payable", "0", "100.00", {
          ledgerAccountId: 10,
          transactionCurrency: "CFA",
          transactionDebitAmount: "0",
          transactionCreditAmount: "60000",
        }),
      ],
      { 8: "300.00", 9: "-200.00", 10: "-100.00" }
    );
    expect(within(dialog).getByRole("columnheader", { name: "Debit" })).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Credit" })).toBeInTheDocument();
    const clearing = rowOf(dialog, "Payroll Clearing");
    expect(clearing).toHaveTextContent("$ 300");
    expect(clearing).toHaveTextContent("November wages");
    expect(rowOf(dialog, "PAYE Payable")).toHaveTextContent("CFA 60,000");
    expect(await within(rowOf(dialog, "Wages Payable")).findByText(/Balance:/)).toHaveTextContent("Balance: $ -200");
    const total = rowOf(dialog, "Total");
    expect(within(total).getAllByText("$ 300")).toHaveLength(2);
    expect(within(dialog).getByText("Journal desc 3")).toBeInTheDocument();
  });

  it("Edit opens the voucher in its Vouchers tab", async () => {
    const { view, dialog } = await openDetails(voucher(4, "Receipt", "50.00"), [
      entry(41, "Cash Till", "50.00", "0", { ledgerAccountId: 2 }),
      entry(42, "Walk-in", "0", "50.00", { customerId: 3 }),
    ]);
    await view.user.click(within(dialog).getByRole("button", { name: "Edit" }));
    expect(view.path()).toBe("/vouchers?edit=4&tab=receipt&from=daybook");
    expect(screen.queryByRole("dialog", { name: "Voucher Details" })).toBeNull();
  });

  it("opens the audited FX correction editor instead of the generic journal editor", async () => {
    const { view, dialog } = await openDetails(
      voucher(9, "Journal", "12.40", { description: "Automatic FX revaluation (2026-11-30)" }),
      [
        entry(91, "Ecobank CFA", "0", "12.40", { bankAccountId: 5 }),
        entry(92, "FX Loss", "12.40", "0", { ledgerAccountId: 6 }),
      ]
    );
    expect(within(dialog).queryByRole("button", { name: "Edit" })).toBeNull();
    await view.user.click(within(dialog).getByRole("button", { name: "Edit / Correct FX" }));
    const correction = await screen.findByRole("dialog", { name: "Correct FX Revaluation" });
    expect(screen.queryByRole("dialog", { name: "Voucher Details" })).toBeNull();
    await view.user.click(within(correction).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Correct FX Revaluation" })).toBeNull());
  });

  it("keeps an already corrected automatic FX revaluation in the audited FX editor", async () => {
    const { dialog } = await openDetails(
      voucher(11, "Journal", "10.00", { description: "Corrected automatic FX revaluation for 2026-11-30" }),
      [
        entry(111, "Ecobank CFA", "0", "10.00", { bankAccountId: 5 }),
        entry(112, "FX Loss", "10.00", "0", { ledgerAccountId: 6 }),
      ]
    );
    expect(within(dialog).queryByRole("button", { name: "Edit" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Edit / Correct FX" })).toBeInTheDocument();
  });

  it("corrects a Zambia automatic FX revaluation on its own date by default", async () => {
    const fx = voucher(12, "Journal", "8.00", { description: "Automatic FX revaluation (2026-11-30)" });
    const { view, dialog } = await openDetails(
      fx,
      [
        entry(121, "Zanaco ZMW", "0", "8.00", { bankAccountId: 5 }),
        entry(122, "FX Loss", "8.00", "0", { ledgerAccountId: 6 }),
      ],
      {},
      { code: "ZM" }
    );
    await view.user.click(within(dialog).getByRole("button", { name: "Edit / Correct FX" }));
    const correction = await screen.findByRole("dialog", { name: "Correct FX Revaluation" });
    expect(within(correction).getByLabelText("Correct accounting date")).toHaveValue(fx.voucherDate.slice(0, 10));
  });

  it("shows a GC owner withdrawal as cash leaving GC Sales Cash, without the clearing leg", async () => {
    const { dialog } = await openDetails(
      voucher(10, "Journal", "500.00", { description: "Owner withdrawal" }),
      [
        entry(101, "Owner Drawings", "500.00", "0", { ledgerAccountId: 20 }),
        entry(102, "GC Owner Withdrawal Clearing", "0", "500.00", { ledgerAccountId: 21 }),
        entry(103, "GC Sales Cash", "500.00", "0", { ledgerAccountId: 22 }),
      ],
      { 20: "500.00", 21: "0", 22: "-1250.00" }
    );
    expect(within(dialog).queryByText("GC Owner Withdrawal Clearing")).toBeNull();
    const cash = rowOf(dialog, "GC Sales Cash");
    expect(
      within(cash)
        .getAllByRole("cell")
        .map((c) => c.textContent?.replace(/Balance.*$/, ""))
    ).toEqual(["GC Sales Cash", "-", "$ 500", "-"]);
    expect(await within(cash).findByText("Balance: $ 1,250")).toBeInTheDocument();
    const total = within(rowOf(dialog, "Total"))
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(total.slice(0, 3)).toEqual(["Total", "$ 500", "$ 500"]);
  });
});
