/**
 * POS sale saving while the device is known to be offline
 * (client/src/pages/pos/hooks/usePosSaleSubmission.ts).
 *
 * With the offline POS cash rollout switched on, a sale that needs the server
 * to verify a shift, a Supplier Partner / Golden Coast company or the original
 * receipt of an edit is refused on the device with an explanation, and nothing
 * is sent. The rollout flag is read when the module loads, so each case loads a
 * fresh copy of the hook after setting the build flag.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { UsePosSaleSubmissionParams } from "@/pages/pos/hooks/usePosSaleSubmission";
import type { PosSalePayload } from "@/pages/pos/pos-components/posTypes";

const REFUSAL = "This sale requires a live connection to verify its shift, company or original receipt.";

const SALE: PosSalePayload = {
  locationId: 12,
  voucherDate: "2026-11-06",
  paymentAccountType: "cash",
  paymentAccountId: 3,
  clientSaleId: "sale-uuid-1",
  items: [{ stockItemId: 5, quantity: 2, rate: 10 }],
};

const realFetch = globalThis.fetch;
let fetchSpy: Mock<typeof fetch>;

beforeEach(() => {
  vi.stubEnv("VITE_OFFLINE_POS_CASH_ENABLED", "1");
  vi.resetModules();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  fetchSpy = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200 }));
  globalThis.fetch = fetchSpy;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

async function saveOffline(options: Partial<UsePosSaleSubmissionParams>, sale: PosSalePayload = SALE) {
  const { usePosSaleSubmission } = await import("@/pages/pos/hooks/usePosSaleSubmission");
  const toast = vi.fn();
  const onSaved = vi.fn();
  const clientSaleIdRef = { current: "sale-uuid-1" };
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
        ...options,
      }),
    { wrapper }
  );
  await waitFor(() => expect(result.current).not.toBeNull());
  await act(async () => {
    await result.current.mutateAsync(sale).catch(() => undefined);
  });
  return { toast, onSaved, clientSaleIdRef };
}

describe("saving a POS sale while known to be offline", () => {
  it("refuses to update an existing receipt and says a live connection is needed", async () => {
    const { toast, onSaved, clientSaleIdRef } = await saveOffline({ editVoucherId: "77" });

    expect(toast).toHaveBeenCalledWith({ title: "Save failed", description: REFUSAL, variant: "destructive" });
    expect(onSaved).not.toHaveBeenCalled();
    // The sale keeps its request identity so a retry online is the same sale.
    expect(clientSaleIdRef.current).toBe("sale-uuid-1");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses a sale rung up in a shift, which the server must verify", async () => {
    const { toast, onSaved } = await saveOffline({}, { ...SALE, shiftId: 4 });

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Save failed", description: REFUSAL }));
    expect(onSaved).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses a Supplier Partner sale, whose company must be verified online", async () => {
    const { toast } = await saveOffline({ isSpCompany: true });

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: REFUSAL }));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses a Golden Coast sale without renewing its request", async () => {
    const { toast, clientSaleIdRef } = await saveOffline({ isGoldenCoastPhase6: true });

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: REFUSAL }));
    expect(clientSaleIdRef.current).toBe("sale-uuid-1");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
