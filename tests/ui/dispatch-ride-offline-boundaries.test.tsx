import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BatchDetail } from "@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanStateTypes";

const batch: BatchDetail = {
  batch: {
    id: 3,
    companyId: 1,
    batchNumber: "DB-3",
    batchDate: "2026-12-18",
    status: "OPEN",
    currency: "USD",
    priceMode: "PROFORMA",
    destination: null,
    proformaId: null,
  },
  customerName: null,
  proforma: null,
  proformaLines: [],
  articleTotals: [],
  rides: [
    {
      id: 5,
      rideNumber: 1,
      truckPlate: null,
      driverName: null,
      status: "LOADING",
      baleCount: 0,
      totalWeightKg: "0",
      totalAmount: "0",
    },
  ],
  offlineScanFingerprints: { "5": "prepared-fingerprint" },
};

async function mount(detail: BatchDetail, route = "/factory/dispatch-batches/3/rides/5/scan") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const { useFactoryDispatchBatchScanState } =
    await import("@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanState");
  const capture = await import("@/lib/offline/factoryBrowserScanCapture");
  const request = await import("@/lib/queryClient");
  const queue = vi
    .spyOn(capture, "queueFactoryBrowserScan")
    .mockRejectedValue(Object.assign(new Error("Queued"), { name: "OfflineQueued" }));
  const post = vi.spyOn(request, "apiRequest");
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).endsWith("/audit")) return Response.json([]);
    return Response.json(detail);
  });
  const memory = memoryLocation({ path: route });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <Router hook={memory.hook}>{children}</Router>
    </QueryClientProvider>
  );
  const hook = renderHook(() => useFactoryDispatchBatchScanState(), { wrapper });
  if (route.includes("/scan")) await waitFor(() => expect(hook.result.current.batchData).toBeDefined());
  return { ...hook, queue, post };
}
describe("offline dispatch ride safety", () => {
  beforeEach(async () => {
    vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
    vi.resetModules();
    const { setKnownOffline } = await import("@/lib/offline/connectivityState");
    setKnownOffline(true);
  });
  afterEach(async () => {
    cleanup();
    const { setKnownOffline } = await import("@/lib/offline/connectivityState");
    setKnownOffline(false);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("saves an eligible prepared scan once and never calls the live posting endpoint", async () => {
    const { result, queue, post } = await mount(batch);
    await act(async () => {
      await expect(result.current.scanMutation.mutateAsync(" BL-7 ")).rejects.toThrow("Queued");
    });
    expect(queue).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        scanType: "dispatch",
        companyId: 1,
        batchId: 3,
        rideId: 5,
        referenceNumber: "BL-7",
        dispatchFingerprint: "prepared-fingerprint",
      }),
    );
    expect(post).not.toHaveBeenCalled();
    expect(result.current.flash).toBe("warn");
    expect(result.current.flashMsg).toContain("not reserved yet");
    expect(result.current.scanInput).toBe("");
  });

  it.each([
    { ...batch, offlineScanFingerprints: undefined },
    { ...batch, batch: { ...batch.batch, companyId: undefined } },
    { ...batch, rides: [] },
    { ...batch, rides: [{ ...batch.rides[0], status: "DISPATCHED" }] },
    { ...batch, batch: { ...batch.batch, status: "INVOICED" } },
    { ...batch, batch: { ...batch.batch, status: "CANCELLED" } },
  ])("refuses offline scanning until ride identity, scope and status are valid", async (detail) => {
    const { result, queue, post } = await mount(detail);
    await act(async () => {
      await expect(result.current.scanMutation.mutateAsync("BL-7")).rejects.toThrow("Prepare this truck ride");
    });
    expect(queue).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(result.current.flash).toBe("error");
  });

  it("prevents closing a truck before reconnecting and synchronizing pending scans", async () => {
    const { result, post } = await mount(batch);
    act(() => result.current.setDispatchOpen(true));
    await act(async () => {
      await expect(result.current.dispatchMutation.mutateAsync()).rejects.toThrow("Reconnect and synchronize");
    });
    expect(post).not.toHaveBeenCalled();
    expect(result.current.dispatchOpen).toBe(false);
  });
});
