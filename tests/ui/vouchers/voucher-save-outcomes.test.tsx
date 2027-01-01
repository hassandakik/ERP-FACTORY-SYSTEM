/** What saving a payment does besides posting: drafts in euro, paired vouchers, and saves kept on the device. */
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useVoucherSaveMutation } from "@/pages/vouchers/useVoucherSaveMutation";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { installFakeApi } from "../fakeApi";

type Inputs = Parameters<typeof useVoucherSaveMutation>[0];
const DATA: VoucherFormData = {
  paymentAccountType: "ledger",
  paymentAccountId: 31,
  paymentAccountName: "Main Cash",
  voucherDate: new Date(2026, 10, 20),
  entries: [{ accountType: "ledger", accountId: 51, accountName: "Rent", amount: "12" }],
  paymentAccountNarration: "",
  notes: "",
  optional: false,
};
const named = (name: string, message = "x", more: object = {}) => Object.assign(new Error(message), { name }, more);

function mount(over: Partial<Inputs> = {}) {
  const request = vi.fn(async (_method: string, _url: string, _body?: unknown) => Response.json({ id: 5 }));
  const spies = {
    setLocation: vi.fn(),
    setWaPendingPrompt: vi.fn(),
    discardPaymentDraft: vi.fn(),
    resetWalletPayment: vi.fn(),
    postWalletPayment: vi.fn(async () => ({ id: 6 })),
  };
  const hook = renderHook(
    () => {
      const form = useForm<VoucherFormData>({ defaultValues: DATA });
      const mutation = useVoucherSaveMutation({
        activeTab: "payment",
        voucherIdToEdit: null,
        isWalletPayment: false,
        fxWalletDraft: null,
        selectedCurrency: "USD",
        voucherEffectiveDate: "",
        modeApiRequest: request,
        paymentPostingCurrency: "USD",
        paymentPostingRate: null,
        paymentAccountType: "ledger",
        paymentAccountId: 31,
        selectedCompany: { id: 1 },
        modePrefix: "",
        form,
        ...spies,
        ...over,
      });
      return { form, mutation, message: useToast().toasts[0] };
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    }
  );
  const save = async (data: Parameters<ReturnType<typeof useVoucherSaveMutation>["mutate"]>[0] = DATA) => {
    act(() => hook.result.current.mutation.mutate(data));
    await waitFor(() =>
      expect(hook.result.current.mutation.isPending || hook.result.current.mutation.isIdle).toBe(false)
    );
  };
  const earlier = hook.result.current.message?.id;
  /** The message shown since this form opened, if any. */
  const newMessage = () => {
    const { message } = hook.result.current;
    return message?.id === earlier ? undefined : message;
  };
  return { ...hook, ...spies, request, save, newMessage };
}
beforeEach(() => queryClient.clear());

describe("saving a payment", () => {
  it("kept on the device clears the form without calling it a failure", async () => {
    const page = mount({ modeApiRequest: vi.fn(async () => Promise.reject(named("OfflineQueued"))) });
    await page.save();
    expect(page.discardPaymentDraft).toHaveBeenCalledOnce();
    expect(page.newMessage()?.title).toBe("Saved on this device");
    expect(page.result.current.form.getValues()).toMatchObject({ paymentAccountId: 0, entries: [{ accountId: 0 }] });
  });

  it("does not repeat a failure the app has already shown, and names one without a reason", async () => {
    const shown = mount({
      modeApiRequest: vi.fn(async () => Promise.reject(named("Error", "x", { _handledGlobally: true }))),
    });
    await shown.save();
    expect(shown.newMessage()).toBeUndefined();
    const silent = mount({ voucherIdToEdit: 9, modeApiRequest: vi.fn(async () => Promise.reject(named("Error", ""))) });
    await silent.save();
    expect(silent.newMessage()).toMatchObject({ description: "Failed to update voucher" });
    expect(silent.result.current.form.getValues("paymentAccountId")).toBe(31);
  });

  it("from a wallet settles the wallet and posts no second voucher", async () => {
    const page = mount({ isWalletPayment: true, voucherEffectiveDate: "2026-11-25" });
    await page.save();
    expect(page.postWalletPayment).toHaveBeenCalledWith(
      DATA,
      expect.objectContaining({ voucherEffectiveDate: "2026-11-25" })
    );
    expect(page.request).not.toHaveBeenCalled();
    expect(page.resetWalletPayment).toHaveBeenCalledOnce();
  });

  it("as an optional euro draft uses the wallet's own book rate", async () => {
    const page = mount({
      isWalletPayment: true,
      fxWalletDraft: { eurBalance: "800", bookUsd: "1000", payoutCurrency: "EUR" },
    });
    await page.save({ ...DATA, optional: true });
    expect(page.postWalletPayment).not.toHaveBeenCalled();
    expect(page.request.mock.calls[0][2]).toMatchObject({
      fxWalletDraft: true,
      currency: "EUR",
      exchangeRate: "0.8000000000",
      optional: true,
    });
  });

  it.each([
    ["a dollar payout", { eurBalance: "800", bookUsd: "1000", payoutCurrency: "USD" }, /Only direct EUR/],
    ["an empty wallet", { eurBalance: "0", bookUsd: "0", payoutCurrency: "EUR" }, /book basis is unavailable/],
  ] as const)("refuses an optional draft from %s", async (_reason, fxWalletDraft, message) => {
    const page = mount({ isWalletPayment: true, fxWalletDraft });
    await page.save({ ...DATA, optional: true });
    expect(page.request).not.toHaveBeenCalled();
    expect(page.newMessage()).toMatchObject({ title: "Save failed", description: expect.stringMatching(message) });
  });
});

describe("a payment that moves money in two companies", () => {
  const mirror = {
    counterpartCashAccount: { type: "bank" as const, id: 4 },
    transferReference: "TRF-1",
    confirmationEvidence: "Bank slip 77",
    reason: "Loan",
    confirmedBoth: true as const,
    allocations: [],
  };

  it("is posted once, as a pair", async () => {
    const api = installFakeApi();
    api.post("/api/vouchers/payment-receipt", { paymentId: 7, intercompanyMirrored: true });
    const page = mount({ paymentPostingRate: 27.5 });
    await page.save({ ...DATA, notes: " Loan to Ndola ", intercompanyMirror: mirror });
    expect(api.callsTo("POST", "/api/vouchers/payment-receipt").map((call) => call.body)).toEqual([
      expect.objectContaining({ intercompanyMirror: mirror, notes: "Loan to Ndola", exchangeRate: "27.5" }),
    ]);
    expect(page.request).not.toHaveBeenCalled();
    expect(page.newMessage()).toMatchObject({ title: "Intercompany vouchers posted together" });
  });

  it("cannot be edited on one side only", async () => {
    const page = mount({ voucherIdToEdit: 9 });
    await page.save({ ...DATA, intercompanyMirror: mirror });
    expect(page.request).not.toHaveBeenCalled();
    expect(page.newMessage()).toMatchObject({ description: expect.stringMatching(/must be reversed together/) });
  });
});
