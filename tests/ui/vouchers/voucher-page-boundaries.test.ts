import { describe, expect, it } from "vitest";
import { paymentPostingTerms } from "@/pages/vouchers/usePaymentReceiptForm";
import {
  checkPaymentReceiptSubmission,
  restoredDraftValues,
  submitPaymentReceipt,
} from "@/pages/vouchers/paymentReceiptSubmission";
import { visibleVoucherSidebarGroups } from "@/pages/vouchers/useVoucherWorkspaceShell";
import { buildVoucherSidebarGroups } from "@/pages/vouchers/voucherSidebarGroups";
import { isRetailManualVoucherTabHidden } from "@/lib/retailVoucherPolicy";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";

// Audit 4.1: the Vouchers page rules that used to live inside the page model's
// 87-field bag are plain functions with explicit inputs.

function voucherForm(entries: Array<{ accountId: number; amount: string }>, optional = false): VoucherFormData {
  return {
    paymentAccountType: "bank",
    paymentAccountId: 1,
    paymentAccountName: "Bank",
    voucherDate: new Date("2026-12-01"),
    entries: entries.map((entry) => ({ accountType: "ledger", accountName: "Rent", ...entry })),
    paymentAccountNarration: "",
    notes: "",
    optional,
  };
}

describe("paymentPostingTerms", () => {
  const base = { selectedCurrency: "USD" as const, dateZmwRate: 27.5, exchangeRate: 1 };

  it("posts a new voucher in the selected currency, ZMW at the approved rate for its date", () => {
    expect(
      paymentPostingTerms({ ...base, voucherIdToEdit: null, editedCurrency: undefined, editedRate: undefined })
    ).toEqual({ postingCurrency: "USD", postingRate: 1 });
    expect(
      paymentPostingTerms({
        ...base,
        selectedCurrency: "ZMW",
        voucherIdToEdit: null,
        editedCurrency: undefined,
        editedRate: undefined,
      })
    ).toEqual({ postingCurrency: "ZMW", postingRate: 27.5 });
  });

  it("keeps an edited voucher's own currency and saved rate", () => {
    expect(paymentPostingTerms({ ...base, voucherIdToEdit: 9, editedCurrency: "ZMW", editedRate: "26.1" })).toEqual({
      postingCurrency: "ZMW",
      postingRate: 26.1,
    });
    expect(paymentPostingTerms({ ...base, voucherIdToEdit: 9, editedCurrency: "EUR", editedRate: "0" })).toEqual({
      postingCurrency: "EUR",
      postingRate: null,
    });
    expect(paymentPostingTerms({ ...base, voucherIdToEdit: 9, editedCurrency: "GBP", editedRate: "2" })).toEqual({
      postingCurrency: "USD",
      postingRate: 1,
    });
  });
});

describe("checkPaymentReceiptSubmission", () => {
  it("needs an approved rate for ZMW unless it is an optional FX-wallet draft", () => {
    const data = voucherForm([{ accountId: 3, amount: "10" }], true);
    expect(
      checkPaymentReceiptSubmission({ data, isWalletPayment: false, postingCurrency: "ZMW", postingRate: null })
    ).toMatchObject({ ok: false, title: "Approved USD/ZMW rate required" });
    expect(
      checkPaymentReceiptSubmission({ data, isWalletPayment: true, postingCurrency: "ZMW", postingRate: null })
    ).toMatchObject({ ok: true });
  });

  it("keeps only lines with an account and a positive amount", () => {
    const data = voucherForm([
      { accountId: 3, amount: "10" },
      { accountId: 0, amount: "5" },
      { accountId: 4, amount: "" },
    ]);
    const check = checkPaymentReceiptSubmission({
      data,
      isWalletPayment: false,
      postingCurrency: "USD",
      postingRate: 1,
    });
    expect(check.ok && check.validEntries.map((entry) => entry.accountId)).toEqual([3]);
    expect(
      checkPaymentReceiptSubmission({
        data: voucherForm([{ accountId: 0, amount: "5" }]),
        isWalletPayment: false,
        postingCurrency: "USD",
        postingRate: 1,
      })
    ).toMatchObject({ ok: false, title: "Validation Error" });
  });

  it("restores a saved draft with its date as a Date", () => {
    expect(restoredDraftValues(null)).toBeNull();
    const cfa = { voucherDate: "2026-12-02", amountCurrency: "CFA", entries: [{ amount: "60000", narration: "Rent" }] };
    expect(restoredDraftValues(cfa, "CFA")).toEqual({
      voucherDate: new Date("2026-12-02"),
      entries: [{ amount: "60000", narration: "Rent" }],
    });
    // Typed in another currency, or before drafts recorded one: the amounts are asked for again.
    expect(restoredDraftValues(cfa, "USD")?.entries).toEqual([{ amount: "", narration: "Rent" }]);
    expect(restoredDraftValues({ ...cfa, amountCurrency: undefined }, "CFA")?.entries[0].amount).toBe("");
    expect(restoredDraftValues({ notes: "x", voucherDate: "2026-12-02" })?.voucherDate).toEqual(new Date("2026-12-02"));
  });
});

describe("visibleVoucherSidebarGroups", () => {
  const keys = (groups: ReturnType<typeof buildVoucherSidebarGroups>) =>
    groups.flatMap((group) => group.items.map((item) => item.key));

  it("shows every voucher type to an ERP company and hides retail manual entry types", () => {
    const all = keys(buildVoucherSidebarGroups());
    expect(
      keys(visibleVoucherSidebarGroups({ isFactoryMode: false, isRetailCompany: false, factoryHiddenTabs: [] }))
    ).toEqual(all);
    const retail = keys(
      visibleVoucherSidebarGroups({ isFactoryMode: false, isRetailCompany: true, factoryHiddenTabs: [] })
    );
    expect(retail).toEqual(all.filter((key) => !isRetailManualVoucherTabHidden(key)));
    expect(retail.length).toBeLessThan(all.length);
  });
});

describe("submitPaymentReceipt", () => {
  function deps(overrides: Partial<Parameters<typeof submitPaymentReceipt<{ pair: number }>>[1]> = {}) {
    const toasts: string[] = [];
    const saved: unknown[] = [];
    return {
      toasts,
      saved,
      deps: {
        isWalletPayment: false,
        postingCurrency: "USD",
        postingRate: 1,
        buildIntercompanyMirror: () => undefined,
        localSupplierVoucher: false,
        confirmWalletPayment: async () => true,
        toast: ((input: { title?: unknown }) => {
          toasts.push(String(input.title));
          return { id: "t", dismiss: () => undefined, update: () => undefined };
        }) as Parameters<typeof submitPaymentReceipt>[1]["toast"],
        save: (payload: unknown) => saved.push(payload),
        ...overrides,
      },
    };
  }
  const data = voucherForm([
    { accountId: 3, amount: "10" },
    { accountId: 0, amount: "" },
  ]);

  it("saves only the valid lines, with the paired transfer when one is verified", async () => {
    const run = deps({ buildIntercompanyMirror: () => ({ pair: 7 }) });
    await submitPaymentReceipt(data, run.deps);
    expect(run.toasts).toEqual([]);
    expect(run.saved).toEqual([{ ...data, entries: [data.entries[0]], intercompanyMirror: { pair: 7 } }]);
  });

  it("refuses an FX-wallet payment that would also post a paired transfer", async () => {
    const run = deps({ isWalletPayment: true, buildIntercompanyMirror: () => ({ pair: 7 }) });
    await submitPaymentReceipt(data, run.deps);
    expect(run.toasts).toEqual(["Choose a normal bank/cash account"]);
    expect(run.saved).toEqual([]);
  });

  it("does not save when the wallet payment is not confirmed, and marks a local supplier voucher", async () => {
    const declined = deps({ isWalletPayment: true, confirmWalletPayment: async () => false });
    await submitPaymentReceipt(data, declined.deps);
    expect(declined.saved).toEqual([]);
    const local = deps({ localSupplierVoucher: true });
    await submitPaymentReceipt(data, local.deps);
    expect(local.saved).toEqual([{ ...data, entries: [data.entries[0]], localSupplierVoucher: true }]);
  });
});
