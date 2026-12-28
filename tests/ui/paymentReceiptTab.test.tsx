/**
 * PaymentReceiptTab — presentation contract for the payment/receipt voucher form.
 *
 * These cover the parts of the redesigned screen that are easy to regress by accident:
 *  - required-field warnings stay hidden until the form is submitted,
 *  - the chosen source account collapses into a summary card,
 *  - the hero total, the action-bar total and the running column all read off the
 *    same entry amounts,
 *  - Save explains why it is disabled.
 *
 * No network, no DB — the component is driven entirely through props.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { useForm, useFieldArray, type DefaultValues } from "react-hook-form";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PaymentReceiptTab } from "@/components/vouchers/PaymentReceiptTab";
import type { Account } from "@/components/AccountSidebar";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { voucherMoney } from "@/pages/vouchers/voucherMoney";
import { renderWithProviders, stubFetch } from "./helpers";

beforeAll(() => stubFetch());

vi.mock("@/contexts/CurrencyContext", () => ({
  useCurrencyContext: () => ({
    selectedCurrency: "USD",
    convertToUSD: (v: number) => v,
    formatAmount: (v: unknown) => `$${Number(v ?? 0).toFixed(2)}`,
  }),
}));

vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({
    formatDisplayDate: (d: unknown) => String(d),
  }),
}));

type HarnessProps = {
  paymentAccountId?: number;
  entries?: React.ComponentProps<typeof PaymentReceiptTab>["entries"];
  /** Any further PaymentReceiptTab props (receipt tab, edit mode, FX payment). */
  extra?: Record<string, unknown>;
  /** Feed the source-account props back from the form, as the voucher page does. */
  live?: boolean;
};
type EntryRow = NonNullable<HarnessProps["entries"]>[number];

const ACCOUNTS: Account[] = [
  { id: 11, type: "supplier", name: "AJ DUBAI", code: "S-11", balance: -1683833.84 },
  { id: 12, type: "ledger", name: "Accrued Rent Payable", code: "L-12", balance: -48600 },
  { id: 13, type: "ledger", name: "Access Cash", code: "L-13", balance: 173.86 },
];
/** The same fixture rows, handed to the autocomplete props that take the combined-account shape. */
const COMBINED_ACCOUNTS = ACCOUNTS as CombinedAccount[];

/** Mounts the tab with a real react-hook-form instance behind it. */
function Harness({ paymentAccountId = 0, entries = [], extra = {}, live = false }: HarnessProps) {
  const rows: EntryRow[] =
    entries.length > 0 ? entries : [{ accountType: "ledger", accountId: 0, accountName: "", amount: "" }];
  const form = useForm<VoucherFormData>({
    // A blank source type is how the page starts; the schema only rejects it on submit.
    defaultValues: {
      voucherDate: new Date("2026-08-01T00:00:00"),
      paymentAccountId,
      paymentAccountType: paymentAccountId > 0 ? "ledger" : "",
      paymentAccountName: paymentAccountId > 0 ? "Access Cash" : "",
      optional: false,
      notes: "",
      entries: rows,
    } as DefaultValues<VoucherFormData>,
  });
  const fieldArray = useFieldArray({ control: form.control, name: "entries" });
  const total = rows.reduce((sum, e) => sum + (parseFloat(e.amount || "0") || 0), 0);
  const watchedId = Number(form.watch("paymentAccountId")) || 0;
  const sourceId = live ? watchedId : paymentAccountId;
  const sourceType = live ? String(form.watch("paymentAccountType") ?? "") : paymentAccountId > 0 ? "ledger" : "";
  const sourceName = live ? String(form.watch("paymentAccountName") ?? "") : paymentAccountId > 0 ? "Access Cash" : "";

  // PaymentReceiptTab is imported statically at the top of this file. It used to
  // be pulled in by a dynamic import() inside a useEffect, with the harness
  // rendering null until it resolved — which raced findBy*'s 1s default timeout.
  // The suite passed in isolation and failed under full-suite load or coverage
  // instrumentation, where transforming the module tree takes longer than the
  // wait window. vi.mock is hoisted above imports, so the context mocks below
  // still apply to a static import.

  // The app mounts a single TooltipProvider at the root; the tab relies on it for
  // the disabled Print/Export explanations.
  return (
    <TooltipProvider>
      <PaymentReceiptTab
        form={form}
        fieldArray={fieldArray}
        entries={rows}
        total={total}
        money={voucherMoney("USD", null)}
        paymentAccountId={sourceId}
        paymentAccountType={sourceType}
        paymentAccountName={sourceName}
        accountBalance={173.86}
        allAccounts={COMBINED_ACCOUNTS}
        sidebarAccounts={ACCOUNTS}
        filteredSidebarAccounts={ACCOUNTS}
        sidebarSearchValue=""
        setSidebarSearchValue={vi.fn()}
        sidebarHighlightedIndex={0}
        setSidebarHighlightedIndex={vi.fn()}
        selectedAccountId={null}
        selectedAccountType={null}
        handleSidebarAccountSelect={vi.fn()}
        handleAmountCommit={vi.fn()}
        handlePrint={vi.fn()}
        onSubmit={vi.fn()}
        activeTab="payment"
        activeRowIndex={null}
        setActiveRowIndex={vi.fn()}
        {...extra}
      />
    </TooltipProvider>
  );
}

describe("PaymentReceiptTab — deferred validation", () => {
  it("does not warn about the missing account on an untouched form", async () => {
    renderWithProviders(<Harness />);
    expect(await screen.findByTestId("button-save-voucher")).toBeInTheDocument();
    expect(screen.queryByTestId("voucher-validation")).not.toBeInTheDocument();
  });

  it("warns once the form has been submitted", async () => {
    renderWithProviders(<Harness />);
    const save = await screen.findByTestId("button-save-voucher");
    // The button is disabled by design, so submit the form directly.
    fireEvent.submit(defined(save.closest("form"), "save.closest('form')"));
    expect(await screen.findByTestId("voucher-validation")).toHaveTextContent("Pay From account is required");
  });
});

describe("PaymentReceiptTab — source account", () => {
  it("shows the picker and no summary card while no account is chosen", async () => {
    renderWithProviders(<Harness />);
    expect(await screen.findByTestId("field-source-picker")).not.toHaveClass("hidden");
    expect(screen.queryByTestId("card-selected-source")).not.toBeInTheDocument();
  });

  it("collapses into a summary card once an account is chosen", async () => {
    renderWithProviders(<Harness paymentAccountId={13} />);
    const card = await screen.findByTestId("card-selected-source");
    expect(card).toHaveTextContent("Access Cash");
    expect(card).toHaveTextContent("Pay From");
    expect(screen.getByTestId("field-source-picker")).toHaveClass("hidden");
  });

  it("reopens the picker via Change", async () => {
    renderWithProviders(<Harness paymentAccountId={13} />);
    fireEvent.click(await screen.findByTestId("button-change-source"));
    expect(screen.getByTestId("field-source-picker")).not.toHaveClass("hidden");
  });
});

describe("PaymentReceiptTab — totals", () => {
  const filled: EntryRow[] = [
    { accountType: "supplier", accountId: 11, accountName: "AJ DUBAI", amount: "1000" },
    { accountType: "ledger", accountId: 12, accountName: "Accrued Rent Payable", amount: "500" },
  ];

  it("states the same total in the hero and the action bar", async () => {
    renderWithProviders(<Harness paymentAccountId={13} entries={filled} />);
    expect(await screen.findByTestId("text-hero-total")).toHaveTextContent("$ 1,500");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("$ 1,500");
  });

  it("accumulates the running column down the rows", async () => {
    renderWithProviders(<Harness paymentAccountId={13} entries={filled} />);
    expect(await screen.findByTestId("text-running-0")).toHaveTextContent("$ 1,000");
    expect(screen.getByTestId("text-running-1")).toHaveTextContent("$ 1,500");
  });

  it("shows an em dash rather than a zero before anything is entered", async () => {
    renderWithProviders(<Harness />);
    expect(await screen.findByTestId("text-hero-total")).toHaveTextContent("—");
  });
});

describe("PaymentReceiptTab — keyboard entry", () => {
  const oneRow: EntryRow[] = [{ accountType: "supplier", accountId: 11, accountName: "AJ DUBAI", amount: "1000" }];

  it("moves from the account field to that row's amount on Tab", async () => {
    renderWithProviders(<Harness paymentAccountId={13} entries={oneRow} />);
    const account = await screen.findByTestId("input-account-0");
    account.focus();
    fireEvent.keyDown(account, { key: "Tab" });

    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("input-amount-0")));
  });

  it("adds the next row when tabbing out of the last amount", async () => {
    renderWithProviders(<Harness paymentAccountId={13} entries={oneRow} />);
    const amount = await screen.findByTestId("input-amount-0");
    expect(screen.queryByTestId("input-account-1")).not.toBeInTheDocument();

    fireEvent.keyDown(amount, { key: "Tab" });

    await waitFor(() => expect(screen.getByTestId("input-account-1")).toBeInTheDocument());
  });

  it("leaves an untouched last row alone instead of stacking blank lines", async () => {
    renderWithProviders(<Harness paymentAccountId={13} />);
    const amount = await screen.findByTestId("input-amount-0");
    fireEvent.keyDown(amount, { key: "Tab" });

    await waitFor(() => expect(screen.queryByTestId("input-account-1")).not.toBeInTheDocument());
  });

  it("goes back to the account field on ArrowLeft", async () => {
    renderWithProviders(<Harness paymentAccountId={13} entries={oneRow} />);
    const amount = await screen.findByTestId("input-amount-0");
    amount.focus();
    fireEvent.keyDown(amount, { key: "ArrowLeft" });

    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("input-account-0")));
  });

  it("never intercepts Shift+Tab", async () => {
    renderWithProviders(<Harness paymentAccountId={13} entries={oneRow} />);
    const account = await screen.findByTestId("input-account-0");
    account.focus();
    fireEvent.keyDown(account, { key: "Tab", shiftKey: true });

    // Focus stays put — the browser's own back-tabbing takes it from here.
    expect(document.activeElement).toBe(account);
  });
});

describe("PaymentReceiptTab — save affordance", () => {
  it("explains why Save is disabled", async () => {
    renderWithProviders(<Harness />);
    expect(await screen.findByTestId("text-save-hint")).toHaveTextContent("Select a Pay From account to save");
  });

  it("drops the hint and enables Save once the voucher is complete", async () => {
    renderWithProviders(
      <Harness
        paymentAccountId={13}
        entries={[{ accountType: "supplier", accountId: 11, accountName: "AJ DUBAI", amount: "1000" }]}
      />
    );
    expect(await screen.findByTestId("button-save-voucher")).toBeEnabled();
    expect(screen.queryByTestId("text-save-hint")).not.toBeInTheDocument();
  });
});

const LINE: EntryRow = { accountType: "ledger", accountId: 12, accountName: "Accrued Rent Payable", amount: "100" };
const SUPPLIER_LINE: EntryRow = {
  accountType: "factorySupplier",
  accountId: 21,
  accountName: "EUR Supplier",
  amount: "100",
};
const FX_WALLET = {
  wallet: { id: 4, ledgerAccountId: 13, accountName: "Access Cash" },
  state: { eur: "500", usd: "550", totalBookUsd: "550" },
  synchronized: true,
};
const fxProps = (overrides: Record<string, unknown> = {}) => ({
  fxWallet: FX_WALLET,
  fxPaymentRate: "1.10",
  fxPayoutCurrency: "USD",
  onFxPaymentRateChange: vi.fn(),
  onFxPayoutCurrencyChange: vi.fn(),
  ...overrides,
});

describe("PaymentReceiptTab — receipt, edit and pending states", () => {
  it("labels the receipt tab and its Receive Into account", async () => {
    renderWithProviders(<Harness paymentAccountId={13} entries={[LINE]} extra={{ activeTab: "receipt" }} />);
    expect(await screen.findByText("Receipt Voucher")).toBeInTheDocument();
    expect(screen.getByTestId("card-selected-source")).toHaveTextContent("Receive Into");
    expect(screen.getByTestId("button-save-voucher")).toHaveTextContent("Save Voucher");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("$ 100");
  });

  it("offers Update in edit mode and says so while it is pending", async () => {
    const { rerender } = renderWithProviders(
      <Harness paymentAccountId={13} entries={[LINE]} extra={{ isEditMode: true, postedEffect: () => -40 }} />
    );
    expect(await screen.findByTestId("button-save-voucher")).toHaveTextContent("Update Voucher");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("$ 100");
    rerender(
      <Harness
        paymentAccountId={13}
        entries={[LINE]}
        extra={{ isEditMode: true, postedEffect: () => -40, isPending: true }}
      />
    );
    expect(screen.getByTestId("button-save-voucher")).toHaveTextContent("Updating…");
    expect(screen.getByTestId("button-save-voucher")).toBeDisabled();
  });

  it("says Saving while a new voucher is pending", async () => {
    renderWithProviders(<Harness paymentAccountId={13} entries={[LINE]} extra={{ isPending: true }} />);
    expect(await screen.findByTestId("button-save-voucher")).toHaveTextContent("Saving…");
  });

  it("saves with Ctrl+Enter only when the voucher can be saved", async () => {
    const onSubmit = vi.fn();
    renderWithProviders(<Harness paymentAccountId={13} entries={[LINE]} extra={{ onSubmit }} />);
    const form = defined(
      (await screen.findByTestId("button-save-voucher")).closest("form"),
      "...utton-save-voucher')).closest('form')"
    );
    fireEvent.keyDown(form, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    const blocked = vi.fn();
    renderWithProviders(<Harness paymentAccountId={0} entries={[LINE]} extra={{ onSubmit: blocked }} />);
    const forms = screen
      .getAllByTestId("button-save-voucher")
      .map((button) => defined(button.closest("form"), "button.closest('form')"));
    fireEvent.keyDown(forms[forms.length - 1], { key: "Enter", metaKey: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(blocked).not.toHaveBeenCalled();
  });
});

describe("PaymentReceiptTab — FX agent payments", () => {
  it("posts a USD payout from the wallet at the agreed rate", async () => {
    renderWithProviders(<Harness paymentAccountId={13} entries={[LINE]} extra={fxProps()} />);
    const save = await screen.findByTestId("button-save-voucher");
    // One save label everywhere; the FX payout currency shows in the action bar total.
    expect(save).toHaveTextContent("Save Voucher");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("USD 100.00");
    expect(save).toBeEnabled();
  });

  it("refuses a USD payout without a rate, beyond the wallet's EUR, or from an unsynchronized wallet", async () => {
    const cases = [
      fxProps({ fxPaymentRate: "0" }),
      fxProps({ fxPaymentRate: "0.10" }), // needs 1,000 EUR; the wallet holds 500
      fxProps({ fxWallet: { ...FX_WALLET, synchronized: false } }),
    ];
    for (const extra of cases) {
      const view = renderWithProviders(<Harness paymentAccountId={13} entries={[LINE]} extra={extra} />);
      expect(await screen.findByTestId("button-save-voucher")).toBeDisabled();
      view.unmount();
    }
  });

  it("refuses FX lines it cannot settle: several lines, or a payment back into the wallet itself", async () => {
    const cases = [[LINE, { ...LINE, accountId: 11 }], [{ ...LINE, accountId: FX_WALLET.wallet.ledgerAccountId }]];
    for (const entries of cases) {
      const view = renderWithProviders(<Harness paymentAccountId={13} entries={entries} extra={fxProps()} />);
      expect(await screen.findByTestId("button-save-voucher")).toBeDisabled();
      view.unmount();
    }
  });

  it("pays a native EUR factory supplier directly including an advance", async () => {
    const direct = (
      fxSupplierEurBalance: number | null,
      fxSupplierEurBasis: "native-ledger" | "broker-statement" = "native-ledger"
    ) => fxProps({ fxPayoutCurrency: "EUR", fxSupplierEurBalance, fxSupplierEurBasis });

    let view = renderWithProviders(<Harness paymentAccountId={13} entries={[SUPPLIER_LINE]} extra={direct(250)} />);
    const save = await screen.findByTestId("button-save-voucher");
    // One save label everywhere; the FX payout currency shows in the action bar total.
    expect(save).toHaveTextContent("Save Voucher");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("EUR 100.00");
    expect(save).toBeEnabled();
    view.unmount();

    for (const [balance, advance] of [
      [50, "50.00"],
      [0, "100.00"],
    ] as const) {
      view = renderWithProviders(<Harness paymentAccountId={13} entries={[SUPPLIER_LINE]} extra={direct(balance)} />);
      expect(await screen.findByTestId("button-save-voucher")).toBeEnabled();
      expect(screen.getByTestId("fx-payment-voucher")).toHaveTextContent(
        `EUR ${advance} will remain as a supplier advance.`
      );
      view.unmount();
    }

    for (const [extra, entries] of [
      [direct(50, "broker-statement"), [SUPPLIER_LINE]],
      [direct(null), [SUPPLIER_LINE]],
      [direct(250), [LINE]],
    ] as const) {
      view = renderWithProviders(<Harness paymentAccountId={13} entries={[...entries]} extra={extra} />);
      expect(await screen.findByTestId("button-save-voucher")).toBeDisabled();
      view.unmount();
    }
  });
});

describe("PaymentReceiptTab — mobile account sheets", () => {
  it("picks the Pay From account from the mobile sheet and collapses it into the summary card", async () => {
    renderWithProviders(<Harness live entries={[LINE]} />);
    fireEvent.click(await screen.findByTestId("input-pay-from-mobile-card"));

    expect(await screen.findByTestId("input-pay-from-mobile-search")).toBeInTheDocument();
    expect(screen.getByTestId("pay-from-mobile-option-11")).toHaveTextContent("AJ DUBAI");
    expect(screen.getByTestId("pay-from-mobile-option-12")).toHaveTextContent("Accrued Rent Payable");
    fireEvent.click(screen.getByTestId("pay-from-mobile-option-13"));

    await waitFor(() => expect(screen.queryByTestId("input-pay-from-mobile-search")).not.toBeInTheDocument());
    const card = await screen.findByTestId("card-selected-source");
    expect(card).toHaveTextContent("Access Cash");
    expect(screen.getByTestId("field-source-picker")).toHaveClass("hidden");
    expect(screen.getByTestId("button-save-voucher")).toBeEnabled();
  });

  it("filters the mobile sheet by name and closes it on Escape without choosing an account", async () => {
    renderWithProviders(<Harness live entries={[LINE]} />);
    fireEvent.click(await screen.findByTestId("input-pay-from-mobile-card"));
    const search = await screen.findByTestId("input-pay-from-mobile-search");

    fireEvent.change(search, { target: { value: "zzz" } });
    expect(await screen.findByText("No accounts match your search")).toBeInTheDocument();

    fireEvent.keyDown(search, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("input-pay-from-mobile-search")).not.toBeInTheDocument());
    expect(screen.queryByTestId("card-selected-source")).not.toBeInTheDocument();
    expect(screen.getByTestId("text-save-hint")).toHaveTextContent("Select a Pay From account to save");
  });

  it("titles the accounts drawer after the row being filled", async () => {
    const view = renderWithProviders(<Harness paymentAccountId={13} entries={[LINE]} />);
    fireEvent.click(await screen.findByTestId("button-open-accounts-drawer"));
    expect(await screen.findByTestId("sheet-accounts-drawer")).toHaveTextContent("Select Account");
    view.unmount();

    renderWithProviders(<Harness paymentAccountId={13} entries={[LINE]} extra={{ activeRowIndex: 0 }} />);
    fireEvent.click(await screen.findByTestId("button-open-accounts-drawer"));
    expect(await screen.findByTestId("sheet-accounts-drawer")).toHaveTextContent("Accounts — Row 1");
  });
});
