/**
 * Intercompany payments live inside the normal Payment and Receipt vouchers,
 * exercised:
 *  - the linked-account check is a bounded, non-queued request; an unrelated
 *    voucher shows nothing, a failed check blocks posting and offers a retry;
 *  - a matched voucher builds the mirror only with the counterpart cash account,
 *    transfer proof and the double confirmation;
 *  - a mirrored save is sent privileged (never queued offline) with a stable
 *    request identity, and a paired voucher cannot be edited individually;
 *  - the pair history links to this company's own voucher and reverses both
 *    vouchers together;
 *  - the voucher sidebar has no separate Intercompany tab.
 */
import React from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  privileged: vi.fn(),
  company: { id: 20, companyType: "erp", role: "Owner" } as Record<string, unknown>,
  toast: vi.fn(),
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequestPrivileged: mocks.privileged,
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: mocks.company, isLoading: false }),
  useOptionalCompany: () => ({ selectedCompany: mocks.company }),
}));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguageCode: () => "en",
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
  useOptionalApplicationLanguage: () => null,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));

import {
  type IntercompanyVoucherMirror,
  useNormalIntercompanyVoucher,
} from "@/pages/vouchers/useNormalIntercompanyVoucher";
import type { UseFormReturn } from "react-hook-form";
import type { RequestDelegate } from "@/lib/factoryApiHelpers";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import IntercompanyVoucherHistory from "@/pages/vouchers/IntercompanyVoucherHistory";
import { useVoucherSaveMutation } from "@/pages/vouchers/useVoucherSaveMutation";
import { buildVoucherSidebarGroups } from "@/pages/vouchers/voucherSidebarGroups";
import { INTERCOMPANY_VOUCHER_EN } from "@/i18n/intercompanyVoucherTranslations";

const PREVIEW = "/api/intercompany-container-trading/payments/voucher-preview";
const json = (body: unknown) => ({ ok: true, json: async () => body }) as Response;

beforeEach(() => {
  mocks.privileged.mockReset();
  mocks.toast.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

function Harness({ onReady }: { onReady: (api: ReturnType<typeof useNormalIntercompanyVoucher>) => void }) {
  const api = useNormalIntercompanyVoucher({
    companyId: 20,
    enabled: true,
    voucherType: "Payment",
    paymentAccountType: "bank",
    paymentAccountId: 8,
    entries: [{ accountType: "supplier", accountId: 303, accountName: "Supplier 303", amount: "100" }],
  });
  onReady(api);
  return <div>{api.details}</div>;
}

function mountHarness() {
  let current!: ReturnType<typeof useNormalIntercompanyVoucher>;
  render(
    <QueryClientProvider client={client()}>
      <Router hook={memoryLocation({ path: "/vouchers" }).hook}>
        <Harness onReady={(api) => (current = api)} />
      </Router>
    </QueryClientProvider>
  );
  return () => current;
}

describe("local ERP supplier settlement", () => {
  it("classifies a mixed supplier and expense voucher as local even when paired preview is disabled for editing", () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client()}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useNormalIntercompanyVoucher({
          companyId: 20,
          enabled,
          allowLocalSupplierVouchers: true,
          voucherType: "Payment",
          paymentAccountType: "ledger",
          paymentAccountId: 8,
          entries: [
            { accountType: "ledger", accountId: 111, accountName: "Expenses", amount: "6" },
            { accountType: "ledger", accountId: 111, accountName: "Expenses", amount: "4" },
            { accountType: "supplier", accountId: 303, accountName: "Supplier 303", amount: "15000" },
          ],
        }),
      { wrapper, initialProps: { enabled: false } }
    );
    expect(result.current.localSupplierVoucher).toBe(true);
    expect(result.current.buildMirror()).toBeUndefined();
    rerender({ enabled: true });
    expect(result.current.localSupplierVoucher).toBe(true);
    expect(result.current.buildMirror()).toBeUndefined();
    expect(mocks.privileged).not.toHaveBeenCalled();
  });
  it("does not require a paired preview for the default supplier payment or receipt", () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client()}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      ({ voucherType }: { voucherType: "Payment" | "Receipt" }) =>
        useNormalIntercompanyVoucher({
          companyId: 20,
          enabled: true,
          allowLocalSupplierVouchers: true,
          voucherType,
          paymentAccountType: "bank",
          paymentAccountId: 8,
          entries: [{ accountType: "supplier", accountId: 303, accountName: "Supplier 303", amount: "100" }],
        }),
      { wrapper, initialProps: { voucherType: "Payment" as "Payment" | "Receipt" } }
    );
    expect(result.current.localSupplierVoucher).toBe(true);
    expect(result.current.buildMirror()).toBeUndefined();
    rerender({ voucherType: "Receipt" });
    expect(result.current.localSupplierVoucher).toBe(true);
    expect(result.current.buildMirror()).toBeUndefined();
    expect(mocks.privileged).not.toHaveBeenCalled();
  });
});

describe("linked-account check on a normal voucher", () => {
  it("rechecks a mobile receipt when an existing form row is filled in place", async () => {
    mocks.privileged.mockResolvedValue(
      json({
        matched: true,
        match: { relationshipId: 44, sourceCompanyId: 10, destinationCompanyId: 20, role: "source-receipt" },
        counterpartCashAccounts: [{ id: 6, companyId: 20, type: "bank", name: "Jnah Bank" }],
        purchaseOrders: [],
        creditTotal: [],
      })
    );
    const entries: VoucherFormData["entries"] = [{ accountType: "ledger", accountId: 0, accountName: "", amount: "" }];
    const queryClient = client();
    const { result, rerender } = renderHook(
      () =>
        useNormalIntercompanyVoucher({
          companyId: 10,
          enabled: true,
          voucherType: "Receipt",
          paymentAccountType: "bank",
          paymentAccountId: 8,
          entries,
        }),
      { wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> }
    );
    expect(result.current.buildMirror()).toBeUndefined();
    entries[0] = {
      accountType: "ledger",
      accountId: 303,
      accountName: "Intercompany Receivable - JNAH",
      amount: "6000",
    };
    rerender();
    expect(() => result.current.buildMirror()).toThrow(/Checking the linked company account/);
    await waitFor(() => expect(result.current.previewQuery.isSuccess).toBe(true));
    expect(mocks.privileged).toHaveBeenCalledWith(
      "POST",
      PREVIEW,
      {
        voucherType: "Receipt",
        paymentAccountType: "bank",
        paymentAccountId: 8,
        entries: [{ accountType: "ledger", accountId: 303 }],
      },
      12_000
    );
    expect(() => result.current.buildMirror()).toThrow(/confirm both movements/);
  });

  it("asks once with a bounded, non-queued request and shows nothing for an unrelated voucher", async () => {
    mocks.privileged.mockResolvedValue(json({ matched: false }));
    const api = mountHarness();
    await waitFor(() => expect(mocks.privileged).toHaveBeenCalledTimes(1));
    expect(mocks.privileged).toHaveBeenCalledWith(
      "POST",
      PREVIEW,
      {
        voucherType: "Payment",
        paymentAccountType: "bank",
        paymentAccountId: 8,
        entries: [{ accountType: "supplier", accountId: 303 }],
      },
      12_000
    );
    await waitFor(() => expect(api().previewQuery.isSuccess).toBe(true));
    expect(screen.queryByTestId("normal-voucher-intercompany")).not.toBeInTheDocument();
    expect(api().buildMirror()).toBeUndefined();
  });

  it("blocks posting while the check failed and lets the user retry", async () => {
    mocks.privileged.mockRejectedValueOnce(new Error("503: offline")).mockResolvedValue(json({ matched: false }));
    const api = mountHarness();
    const alert = await screen.findByTestId("ic-normal-error");
    expect(alert).toHaveTextContent("503: offline");
    expect(() => api().buildMirror()).toThrow("503: offline");
    fireEvent.click(screen.getByRole("button", { name: /retry|try again/i }));
    await waitFor(() => expect(mocks.privileged).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId("ic-normal-error")).not.toBeInTheDocument());
  });

  it("reports the actual finance-permission refusal rather than claiming both companies are offline", async () => {
    const message =
      "Actual intercompany money transfers require verified finance permissions in both Properties and destination ERP";
    mocks.privileged.mockRejectedValue(
      Object.assign(new Error(message), { status: 403, code: "IC_PAYMENT_PAIR_MEMBERSHIP" })
    );
    const api = mountHarness();
    await screen.findByTestId("ic-normal-error");
    expect(() => api().buildMirror()).toThrow(message);
  });

  it("builds the mirror only with the counterpart account, transfer proof and both confirmations", async () => {
    const user = userEvent.setup();
    mocks.privileged.mockResolvedValue(
      json({
        matched: true,
        match: { relationshipId: 44, sourceCompanyId: 10, destinationCompanyId: 20, role: "destination-payment" },
        counterpartCashAccounts: [{ id: 6, companyId: 10, type: "bank", name: "Properties Bank" }],
        purchaseOrders: [{ tradeId: 71, version: 3, containerNumber: "MSCU1", unpaid: "100.00" }],
        creditTotal: [],
      })
    );
    const api = mountHarness();
    expect(await screen.findByTestId("normal-voucher-intercompany")).toBeInTheDocument();
    expect(() => api().buildMirror()).toThrow(/Choose the linked company's bank\/cash account/);

    await user.type(screen.getByLabelText(INTERCOMPANY_VOUCHER_EN.linkedReference), "TRF-2026-77");
    await user.type(screen.getByLabelText(INTERCOMPANY_VOUCHER_EN.linkedEvidence), "Bank slip 7781");
    await user.type(screen.getByLabelText(INTERCOMPANY_VOUCHER_EN.linkedReason), "Container payment");
    await user.type(screen.getByLabelText("Allocate to PO MSCU1"), "60.00");
    expect(() => api().buildMirror()).toThrow(/confirm both movements/);
    await user.click(screen.getByRole("checkbox"));
    expect(api().buildMirror()).toEqual({
      counterpartCashAccount: { type: "bank", id: 6 },
      transferReference: "TRF-2026-77",
      confirmationEvidence: "Bank slip 7781",
      reason: "Container payment",
      confirmedBoth: true,
      allocations: [{ tradeId: 71, expectedVersion: 3, amount: "60.00" }],
    });
  });
});

type Submission = Parameters<ReturnType<typeof useVoucherSaveMutation>["mutate"]>[0];

describe("saving a voucher", () => {
  function saveHook(
    voucherIdToEdit: number | null,
    modeApiRequest = vi.fn<RequestDelegate>(async () => json({ id: 1 }))
  ) {
    // The save only resets the form after a successful post.
    const reset: UseFormReturn<VoucherFormData>["reset"] = () => undefined;
    const form = { reset } as UseFormReturn<VoucherFormData>;
    const { result } = renderHook(
      () =>
        useVoucherSaveMutation({
          activeTab: "payment",
          voucherIdToEdit,
          isWalletPayment: false,
          fxWalletDraft: null,
          postWalletPayment: vi.fn(),
          resetWalletPayment: vi.fn(),
          selectedCurrency: "USD",
          voucherEffectiveDate: "",
          modeApiRequest: modeApiRequest,
          paymentPostingCurrency: "USD",
          paymentPostingRate: null,
          paymentAccountType: "bank",
          paymentAccountId: 8,
          selectedCompany: { id: 20 },
          modePrefix: "",
          setLocation: vi.fn(),
          form: form,
          setWaPendingPrompt: vi.fn(),
          discardPaymentDraft: vi.fn(),
        }),
      { wrapper: ({ children }) => <QueryClientProvider client={client()}>{children}</QueryClientProvider> }
    );
    return { result, modeApiRequest };
  }
  const formData = (mirror?: IntercompanyVoucherMirror): Submission => ({
    voucherDate: new Date("2026-06-10T00:00:00"),
    paymentAccountType: "bank",
    paymentAccountId: 8,
    paymentAccountName: "Bank",
    entries: [{ accountType: "supplier", accountId: 303, accountName: "Supplier 303", amount: "100" }],
    notes: "Container payment",
    optional: false,
    ...(mirror ? { intercompanyMirror: mirror } : {}),
  });
  const mirror: IntercompanyVoucherMirror = {
    counterpartCashAccount: { type: "bank", id: 6 },
    transferReference: "TRF-2026-77",
    confirmationEvidence: "Bank slip 7781",
    reason: "Container payment",
    confirmedBoth: true,
    allocations: [],
  };

  it("sends a mirrored voucher privileged, never through the offline-capable request, with a request identity", async () => {
    mocks.privileged.mockResolvedValue(json({ intercompanyMirrored: true, paymentId: 5 }));
    const { result, modeApiRequest } = saveHook(null);
    act(() => result.current.mutate(formData(mirror)));
    await waitFor(() => expect(mocks.privileged).toHaveBeenCalled());
    const [method, url, body] = mocks.privileged.mock.calls[0];
    expect([method, url]).toEqual(["POST", "/api/vouchers/payment-receipt"]);
    expect(body).toMatchObject({ voucherType: "Payment", intercompanyMirror: mirror });
    expect(typeof body.clientRequestId).toBe("string");
    expect(modeApiRequest).not.toHaveBeenCalled();
  });

  it("refuses to edit a paired voucher individually and posts an ordinary one normally", async () => {
    const edit = saveHook(41);
    act(() => edit.result.current.mutate(formData(mirror)));
    await waitFor(() => expect(edit.result.current.isError).toBe(true));
    expect(edit.result.current.error?.message).toMatch(/reversed together/);
    expect(mocks.privileged).not.toHaveBeenCalled();
    cleanup();

    const ordinary = saveHook(null);
    act(() => ordinary.result.current.mutate(formData()));
    await waitFor(() => expect(ordinary.modeApiRequest).toHaveBeenCalled());
    expect(ordinary.modeApiRequest.mock.calls[0].slice(0, 2)).toEqual(["POST", "/api/vouchers/payment-receipt"]);
    expect(mocks.privileged).not.toHaveBeenCalled();
  });
});

describe("linked payment history", () => {
  it("links to this company's own voucher and reverses both vouchers together", async () => {
    const user = userEvent.setup();
    mocks.company = { id: 20, companyType: "erp", role: "Owner" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({
          relationshipId: 44,
          history: [
            {
              id: 5,
              status: "confirmed",
              paymentDate: "2026-06-10",
              transferReference: "TRF-2026-77",
              currency: "USD",
              nativeAmount: "100.00",
              baseAmount: "100.00",
              credit: "0.00",
              sourceVoucherId: 51,
              destinationVoucherId: 62,
            },
          ],
        })
      )
    );
    mocks.privileged.mockResolvedValue(json({ reversed: true }));
    render(
      <QueryClientProvider client={client()}>
        <Router hook={memoryLocation({ path: "/vouchers" }).hook}>
          <IntercompanyVoucherHistory
            relationshipId={44}
            companyId={20}
            sourceCompanyId={10}
            destinationCompanyId={20}
          />
        </Router>
      </QueryClientProvider>
    );
    await user.click(screen.getByRole("button", { name: /linked payment history/i }));
    expect(await screen.findByRole("link", { name: "Open voucher" })).toHaveAttribute("href", "/voucher-detail/62");

    await user.click(screen.getByRole("button", { name: "Reverse both" }));
    const post = screen.getByRole("button", { name: "Post coordinated reversal" });
    expect(post).toBeDisabled();
    await user.type(screen.getByLabelText("Reversal reason"), "Bank recalled it");
    for (const box of screen.getAllByRole("checkbox")) await user.click(box);
    await user.click(post);
    await waitFor(() => expect(mocks.privileged).toHaveBeenCalled());
    expect(mocks.privileged).toHaveBeenCalledWith(
      "POST",
      "/api/intercompany-container-trading/payments/5/reverse",
      expect.objectContaining({
        reason: "Bank recalled it",
        confirmedSourceReversal: true,
        confirmedDestinationReversal: true,
      })
    );
  });
});

describe("voucher sidebar", () => {
  it("has no separate Intercompany tab", () => {
    const keys = buildVoucherSidebarGroups().flatMap((group) => group.items.map((item) => item.key));
    expect(keys).toContain("payment");
    expect(keys).toContain("receipt");
    expect(keys.some((key) => key.includes("intercompany"))).toBe(false);
  });
});
