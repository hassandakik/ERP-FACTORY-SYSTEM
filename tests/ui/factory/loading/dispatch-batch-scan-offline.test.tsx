/**
 * Dispatch ride scanning in a build with Offline mode switched on. The flag is
 * read when its module loads, so each case stubs the build variable and loads a
 * fresh copy of the scan-state hook and the connectivity state it reads. While
 * the app knows it is offline, a scan for a ride that was never prepared while
 * connected is refused before anything is queued, and dispatching the truck is
 * refused until the device reconnects and syncs.
 */
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BatchDetail } from "@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanStateTypes";
import { installFakeApi } from "../../fakeApi";

const detail: BatchDetail = {
  batch: {
    id: 3,
    companyId: 2,
    batchNumber: "DB-0003",
    batchDate: "2026-12-01",
    status: "OPEN",
    currency: "USD",
    priceMode: "PROFORMA",
    destination: null,
    proformaId: null,
  },
  customerName: null,
  proforma: null,
  proformaLines: [],
  rides: [
    {
      id: 5,
      rideNumber: 2,
      truckPlate: null,
      driverName: null,
      status: "LOADING",
      baleCount: 0,
      totalWeightKg: "0",
      totalAmount: "0",
    },
  ],
  articleTotals: [],
};

async function mountOfflineScanner() {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
  const api = installFakeApi();
  api.get("/api/factory/dispatch-batches/3", detail);
  api.get("/api/factory/dispatch-batches/3/audit", []);
  const [{ useFactoryDispatchBatchScanState }, connectivity] = await Promise.all([
    import("@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanState"),
    import("@/lib/offline/connectivityState"),
  ]);
  connectivity.setKnownOffline(true);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const memory = memoryLocation({ path: "/factory/dispatch-batches/3/rides/5/scan" });
  function Providers({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <Router hook={memory.hook}>{children}</Router>
      </QueryClientProvider>
    );
  }
  const view = renderHook(() => useFactoryDispatchBatchScanState(), { wrapper: Providers });
  await waitFor(() => expect(view.result.current.thisRide?.id).toBe(5));
  return { api, view, connectivity };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("Dispatch ride scanning with Offline mode on", () => {
  it("refuses an offline scan for a ride that was not prepared while connected", async () => {
    const { api, view, connectivity } = await mountOfflineScanner();
    try {
      expect(view.result.current.canScan).toBe(true);
      act(() => view.result.current.scanMutation.mutate("BL-0001"));

      await waitFor(() => expect(view.result.current.flash).toBe("error"));
      expect(view.result.current.flashMsg).toBe("Prepare this truck ride while connected before scanning offline.");
      expect(api.callsTo("POST", "/api/factory/dispatch-truck-rides/5/scan-bale")).toEqual([]);
    } finally {
      connectivity.setKnownOffline(false);
    }
  });

  it("refuses to dispatch the truck until the device reconnects", async () => {
    const { api, view, connectivity } = await mountOfflineScanner();
    try {
      act(() => view.result.current.setDispatchOpen(true));
      act(() => view.result.current.dispatchMutation.mutate());

      await waitFor(() =>
        expect(view.result.current.dispatchMutation.error?.message).toBe(
          "Reconnect and synchronize truck scans before dispatching."
        )
      );
      expect(view.result.current.dispatchOpen).toBe(false);
      expect(api.callsTo("POST", "/api/factory/dispatch-truck-rides/5/dispatch")).toEqual([]);
    } finally {
      connectivity.setKnownOffline(false);
    }
  });
});
