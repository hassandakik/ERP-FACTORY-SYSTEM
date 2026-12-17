/**
 * With the browser's offline controls built in, an ordinary POS cash sale may
 * be saved on the device while offline, but a sale that the cloud has to check
 * at the moment it happens (an edit of an existing receipt, a Supplier Partner
 * or Golden Coast company, or a sale tied to a shift) is refused with a reason
 * and nothing is sent. A failure the app already showed is not shown twice,
 * and a queued answer for a sale that is no longer on screen leaves the
 * current cart alone.
 *
 * The hook runs against a real React Query client; the build flag comes from
 * the environment, so the real modules are re-imported with it set, and the
 * transport is spied on its real module namespace.
 */
import React from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { usePosSaleSubmission as UsePosSaleSubmission } from "@/pages/pos/hooks/usePosSaleSubmission";
import type { PosSalePayload } from "@/pages/pos/pos-components/posTypes";

type Params = Parameters<typeof UsePosSaleSubmission>[0];

const sale = (overrides: Partial<PosSalePayload> = {}): PosSalePayload => ({
  locationId: 12,
  voucherDate: "2026-06-15",
  paymentAccountType: "cash",
  paymentAccountId: 3,
  currency: "USD",
  clientSaleId: "sale-1",
  items: [{ stockItemId: 5, quantity: 2, rate: 10 }],
  ...overrides,
});

async function renderSubmission(offline: boolean, overrides: Partial<Params> = {}) {
  vi.stubEnv("VITE_OFFLINE_POS_CASH_ENABLED", "1");
  vi.resetModules();
  const connectivity = await import("@/lib/offline/connectivityState");
  connectivity.setKnownOffline(offline);
  const queryClientModule = await import("@/lib/queryClient");
  const transport = vi.spyOn(queryClientModule, "apiRequest");
  const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
  const { usePosSaleSubmission } = await import("@/pages/pos/hooks/usePosSaleSubmission");
  const toast = vi.fn();
  const onSaved = vi.fn();
  const onQueued = vi.fn();
  const clientSaleIdRef = { current: "sale-1" };
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () =>
      usePosSaleSubmission({
        activeLocation: null,
        rows: [],
        clientSaleIdRef,
        toast,
        onSaved,
        onQueued,
        ...overrides,
      }),
    { wrapper }
  );
  const save = (payload: PosSalePayload) => act(() => result.current.mutateAsync(payload).catch(() => undefined));
  return { save, transport, toast, onSaved, onQueued, clientSaleIdRef };
}

afterEach(async () => {
  const connectivity = await import("@/lib/offline/connectivityState");
  connectivity.setKnownOffline(false);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const LIVE_ONLY = "This sale requires a live connection to verify its shift, company or original receipt.";

describe("POS sales that need the cloud while offline", () => {
  it.each([
    ["an edit of an existing receipt", { editVoucherId: "900" }, {}],
    ["a Supplier Partner sale", { isSpCompany: true }, {}],
    ["a Golden Coast sale", { isGoldenCoastPhase6: true }, {}],
    ["a sale tied to a shift", {}, { shiftId: 4 }],
  ])("refuses %s and sends nothing", async (_case, params: Partial<Params>, payload: Partial<PosSalePayload>) => {
    const { save, transport, toast, onSaved, onQueued, clientSaleIdRef } = await renderSubmission(true, params);
    await save(sale(payload));
    expect(transport).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ title: "Save failed", description: LIVE_ONLY, variant: "destructive" });
    expect(onSaved).not.toHaveBeenCalled();
    expect(onQueued).not.toHaveBeenCalled();
    // The same sale can be saved once the connection is back.
    expect(clientSaleIdRef.current).toBe("sale-1");
  });

  it("sends the same kinds of sale normally while connected", async () => {
    const { save, transport, toast } = await renderSubmission(false, { editVoucherId: "900" });
    transport.mockRejectedValueOnce(new Error("Receipt is locked"));
    await save(sale({ shiftId: 4 }));
    expect(transport).toHaveBeenCalledWith("PUT", "/api/vouchers/900/sales", expect.any(Object));
    expect(toast).toHaveBeenCalledWith({
      title: "Save failed",
      description: "Receipt is locked",
      variant: "destructive",
    });
  });
});

describe("failures and queued answers", () => {
  it("does not show a failure the app already showed", async () => {
    const { save, transport, toast } = await renderSubmission(false);
    transport.mockRejectedValueOnce(Object.assign(new Error("Session expired"), { _handledGlobally: true }));
    await save(sale());
    expect(transport).toHaveBeenCalledWith(
      "POST",
      "/api/pos/sales",
      expect.objectContaining({ clientSaleId: "sale-1" })
    );
    expect(toast).not.toHaveBeenCalled();
  });

  it("leaves the current cart alone when a sale that is no longer on screen is queued", async () => {
    const { save, transport, toast, onQueued, clientSaleIdRef } = await renderSubmission(false);
    clientSaleIdRef.current = "sale-2";
    transport.mockRejectedValueOnce(Object.assign(new Error("queued"), { name: "OfflineQueued" }));
    await save(sale({ clientSaleId: "sale-1" }));
    expect(clientSaleIdRef.current).toBe("sale-2");
    expect(onQueued).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});
