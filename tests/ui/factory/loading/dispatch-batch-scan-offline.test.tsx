/**
 * Dispatch truck-ride scanning with browser offline mode built in: offline, a
 * scan is saved on this device as a pending truck scan only for a ride that was
 * prepared while connected (its scan fingerprint is known), and a truck is
 * marked dispatched only after every saved scan has been confirmed by the
 * cloud. The ride's data must load before anything can be scanned.
 *
 * The hook runs in a real router and React Query client. The build flag comes
 * from the environment, so the real modules are re-imported with it set; the
 * offline capture and the transport are spied on their real module namespaces.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BatchDetail } from "@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanStateTypes";
import { installFakeApi, respond } from "../../fakeApi";

const BATCH = "/api/factory/dispatch-batches/3";
const ROUTE = "/factory/dispatch-batches/3/rides/5/scan";

function detail(fingerprints?: Record<string, string>): BatchDetail {
  return {
    batch: {
      id: 3,
      companyId: 12,
      batchNumber: "DB-0003",
      batchDate: "2026-06-15",
      status: "OPEN",
      currency: "USD",
      priceMode: "PROFORMA",
      destination: null,
      proformaId: null,
    },
    offlineScanFingerprints: fingerprints,
    customerName: null,
    proforma: null,
    proformaLines: [],
    rides: [
      {
        id: 5,
        rideNumber: 1,
        truckPlate: "ABZ 1234",
        driverName: null,
        status: "LOADING",
        baleCount: 0,
        totalWeightKg: "0",
        totalAmount: "0",
      },
    ],
    articleTotals: [],
  };
}

async function renderScanner(options: { offline: boolean; batch?: BatchDetail | ReturnType<typeof respond> }) {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
  vi.resetModules();
  const connectivity = await import("@/lib/offline/connectivityState");
  const capture = await import("@/lib/offline/factoryBrowserScanCapture");
  const queryClientModule = await import("@/lib/queryClient");
  const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
  const { Router } = await import("wouter");
  const { memoryLocation } = await import("wouter/memory-location");
  const { useFactoryDispatchBatchScanState } =
    await import("@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanState");
  const api = installFakeApi();
  api.get(BATCH, options.batch ?? detail({ "5": "fp-ride-5" }));
  api.get(`${BATCH}/audit`, []);
  const transport = vi.spyOn(queryClientModule, "apiRequest");
  const queueScan = vi.spyOn(capture, "queueFactoryBrowserScan");
  const confirmScans = vi.spyOn(capture, "assertFactoryScansConfirmed");
  connectivity.setKnownOffline(options.offline);
  const memory = memoryLocation({ path: ROUTE, record: true });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <Router hook={memory.hook}>{children}</Router>
    </QueryClientProvider>
  );
  const { result } = renderHook(() => useFactoryDispatchBatchScanState(), { wrapper });
  return { result, api, transport, queueScan, confirmScans, memory, connectivity };
}

afterEach(async () => {
  const connectivity = await import("@/lib/offline/connectivityState");
  connectivity.setKnownOffline(false);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("scanning a truck ride offline", () => {
  it("saves the scan on this device as a pending truck scan of the prepared ride", async () => {
    const { result, transport, queueScan } = await renderScanner({ offline: true });
    queueScan.mockRejectedValue(Object.assign(new Error("OFFLINE_SAVED_ON_DEVICE"), { name: "OfflineQueued" }));
    await waitFor(() => expect(result.current.canScan).toBe(true));
    await waitFor(() => expect(result.current.thisRide?.id).toBe(5));
    await act(() => result.current.scanMutation.mutateAsync("  BL-0009 ").catch(() => undefined));
    expect(queueScan).toHaveBeenCalledWith(
      expect.objectContaining({
        scanType: "dispatch",
        companyId: 12,
        batchId: 3,
        rideId: 5,
        referenceNumber: "BL-0009",
        dispatchFingerprint: "fp-ride-5",
      })
    );
    expect(transport).not.toHaveBeenCalled();
    expect(result.current.flash).toBe("warn");
    expect(result.current.flashMsg).toBe("Saved offline — pending truck scan, not reserved yet");
    expect(result.current.scanInput).toBe("");
  });

  it("refuses an offline scan for a ride that was not prepared while connected", async () => {
    const { result, transport, queueScan } = await renderScanner({ offline: true, batch: detail({ "6": "fp-6" }) });
    await waitFor(() => expect(result.current.thisRide?.id).toBe(5));
    await act(() => result.current.scanMutation.mutateAsync("BL-0009").catch(() => undefined));
    expect(queueScan).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
    expect(result.current.flash).toBe("error");
    expect(result.current.flashMsg).toBe("Prepare this truck ride while connected before scanning offline.");
  });

  it("refuses an offline scan before the ride has loaded", async () => {
    const { result, queueScan } = await renderScanner({
      offline: true,
      batch: respond(503, { message: "Batch unavailable" }),
    });
    await waitFor(() => expect(result.current.batchLoading).toBe(false));
    expect(result.current.batchData).toBeUndefined();
    await act(() => result.current.scanMutation.mutateAsync("BL-0009").catch(() => undefined));
    expect(queueScan).not.toHaveBeenCalled();
    expect(result.current.flashMsg).toBe("Prepare this truck ride while connected before scanning offline.");
  });
});

describe("dispatching a truck in the offline build", () => {
  it("does not dispatch while saved scans are unconfirmed", async () => {
    const { result, transport, confirmScans, memory } = await renderScanner({ offline: false });
    confirmScans.mockRejectedValue(new Error("Synchronize the truck scans saved on this device first."));
    await waitFor(() => expect(result.current.thisRide?.id).toBe(5));
    act(() => result.current.setDispatchOpen(true));
    await act(() => result.current.dispatchMutation.mutateAsync().catch(() => undefined));
    expect(transport).not.toHaveBeenCalled();
    expect(result.current.dispatchOpen).toBe(false);
    expect(memory.history.at(-1)).toBe(ROUTE);
  });

  it("dispatches once every saved scan is confirmed, and returns to the batch", async () => {
    const { result, transport, confirmScans, memory } = await renderScanner({ offline: false });
    confirmScans.mockResolvedValue(undefined);
    transport.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await waitFor(() => expect(result.current.thisRide?.id).toBe(5));
    await act(() => result.current.dispatchMutation.mutateAsync());
    expect(confirmScans).toHaveBeenCalledTimes(1);
    expect(transport).toHaveBeenCalledWith("POST", "/api/factory/dispatch-truck-rides/5/dispatch", {});
    expect(memory.history.at(-1)).toBe("/factory/dispatch-batches/3");
  });
});
