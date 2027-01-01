import React from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UsePosSaleSubmissionParams } from "@/pages/pos/hooks/usePosSaleSubmission";
import type { PosSalePayload } from "@/pages/pos/pos-components/posTypes";

const sale: PosSalePayload = {
  clientSaleId: "sale-1",
  locationId: 7,
  items: [{ stockItemId: 1, quantity: 1, rate: 10 }],
};

async function setup(overrides: Partial<UsePosSaleSubmissionParams> = {}) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const { usePosSaleSubmission } = await import("@/pages/pos/hooks/usePosSaleSubmission");
  const submission = await import("@/pages/pos/hooks/submitPosSale");
  const { useToast } = await import("@/hooks/use-toast");
  const submit = vi.spyOn(submission, "submitPosSale");
  const params = {
    activeLocation: null,
    rows: [],
    clientSaleIdRef: { current: "sale-1" },
    toast: vi.fn(),
    onSaved: vi.fn(),
    onQueued: vi.fn(),
    ...overrides,
  } satisfies UsePosSaleSubmissionParams;
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => ({ sale: usePosSaleSubmission(params), message: useToast().toasts[0] }), { wrapper });
  async function save(payload: PosSalePayload) {
    await act(async () => {
      await hook.result.current.sale.mutateAsync(payload).catch(() => undefined);
    });
  }
  return { submit, params, save, shown: () => hook.result.current.message };
}

describe("POS offline submission boundary", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
    vi.resetModules();
  });

  afterEach(async () => {
    const { setKnownOffline } = await import("@/lib/offline/connectivityState");
    setKnownOffline(false);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    ["shift", {}, { ...sale, shiftId: 3 }],
    ["edit", { editVoucherId: "9" }, sale],
    ["supplier partner", { isSpCompany: true }, sale],
    ["Golden Coast", { isGoldenCoastPhase6: true }, sale],
  ] as const)("refuses a %s sale offline before any posting", async (_name, overrides, payload) => {
    const { setKnownOffline } = await import("@/lib/offline/connectivityState");
    setKnownOffline(true);
    const { submit, params, save, shown } = await setup(overrides);
    await save(payload);
    expect(submit).not.toHaveBeenCalled();
    expect(params.onSaved).not.toHaveBeenCalled();
    expect(shown()).toMatchObject({
      description: expect.stringContaining("requires a live connection"),
      variant: "destructive",
    });
  });

  it("renews only the queued cart's identity and never presents a receipt", async () => {
    const { setKnownOffline } = await import("@/lib/offline/connectivityState");
    setKnownOffline(true);
    const { submit, params, save } = await setup();
    submit.mockRejectedValue(Object.assign(new Error("Queued"), { name: "OfflineQueued" }));
    await save(sale);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(params.clientSaleIdRef.current).not.toBe("sale-1");
    expect(params.onQueued).toHaveBeenCalledTimes(1);
    const next = params.clientSaleIdRef.current;
    await save(sale);
    expect(params.clientSaleIdRef.current).toBe(next);
    expect(params.onQueued).toHaveBeenCalledTimes(1);
    expect(params.onSaved).not.toHaveBeenCalled();
  });

  it("returns the online receipt and an optional WhatsApp target for new sales", async () => {
    const location = {
      id: 7,
      code: "S7",
      name: "Shop 7",
      city: null,
      state: null,
      country: null,
      whatsappGroupChatId: "group",
    };
    const { submit, params, save } = await setup({ activeLocation: location });
    submit.mockResolvedValue({ voucher: { id: 42, voucherNumber: "SV-42" }, location: { id: 7 } });
    await save(sale);
    expect(params.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({
        isNew: true,
        whatsAppTarget: { voucherId: 42, locationId: 7 },
      })
    );
    expect(params.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Sale Saved" }));
    expect(params.clientSaleIdRef.current).not.toBe("sale-1");
  });

  it("uses the returned location for WhatsApp when no active location is present", async () => {
    const { submit, params, save } = await setup();
    submit.mockResolvedValue({
      voucher: { id: 42, voucherNumber: "SV-42" },
      location: { id: 8, whatsappGroupChatId: "group" },
    });
    await save(sale);
    expect(params.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ whatsAppTarget: { voucherId: 42, locationId: 8 } })
    );
    submit.mockResolvedValue({ voucher: { id: 43, voucherNumber: "SV-43" }, location: { id: 8 } });
    await save(sale);
    expect(params.onSaved).toHaveBeenLastCalledWith(expect.objectContaining({ whatsAppTarget: null }));
  });

  it("never issues a WhatsApp message for edits or prints a closed-period correction as a new receipt", async () => {
    const onCorrectionSaved = vi.fn();
    const { submit, params, save } = await setup({ editVoucherId: "42", onCorrectionSaved });
    submit.mockResolvedValueOnce({
      voucher: { id: 42, voucherNumber: "SV-42" },
      location: { id: 8, whatsappGroupChatId: "group" },
    });
    await save(sale);
    expect(params.onSaved).toHaveBeenCalledWith(expect.objectContaining({ isNew: false, whatsAppTarget: null }));
    expect(params.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Sale Updated" }));
    submit.mockResolvedValueOnce({ closedPeriodCorrection: true, message: "Corrected", correctionAmount: "2" });
    await save(sale);
    expect(onCorrectionSaved).toHaveBeenCalledTimes(1);
    expect(params.onSaved).toHaveBeenCalledTimes(1);
  });

  it("does not duplicate a globally handled failure or retain a conflicting Golden Coast sale identity", async () => {
    const { submit, params, save, shown } = await setup({ isGoldenCoastPhase6: true });
    submit.mockRejectedValueOnce(Object.assign(new Error("Refused"), { _handledGlobally: true }));
    await save(sale);
    expect(shown()).toBeUndefined();
    expect(params.clientSaleIdRef.current).toBe("sale-1");
    submit.mockRejectedValueOnce(Object.assign(new Error("Conflict"), { code: "POSTING_IDEMPOTENCY_CONFLICT" }));
    await save(sale);
    expect(params.clientSaleIdRef.current).not.toBe("sale-1");
    expect(shown()?.title).toBe("Sale request refreshed");
    expect(params.onSaved).not.toHaveBeenCalled();
  });
});
