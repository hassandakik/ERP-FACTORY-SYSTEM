/**
 * Daily Scan with browser offline mode built in: without a connection a scan is
 * kept on this device as pending only for a bale of the prepared day, and is
 * never shown as verified before the cloud confirmed it.
 *
 * The build flag comes from the environment, so the real modules are imported
 * again with it set; the device capture is spied on its own module.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installFakeApi } from "../../fakeApi";

const SCANS = "/api/factory/daily-bale-scans";
const today = () => new Date().toLocaleDateString("en-CA");
const bale = (id: number, extra: object = {}) => ({
  id,
  company_id: 12,
  reference_number: `REF-${id}`,
  article_code: "HMD-101",
  product_name: "LADY DRESS",
  weight_kg: "45",
  status: "IN_STOCK",
  is_in_loading_order: false,
  is_deleted: false,
  date_bale_produced: today(),
  worker_name: "Ali",
  scan_id: null,
  scanned_at: null,
  ...extra,
});

async function openOffline() {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
  vi.resetModules();
  const connectivity = await import("@/lib/offline/connectivityState");
  const capture = await import("@/lib/offline/factoryBrowserScanCapture");
  const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
  const { useDailyScanState } = await import("@/pages/factory/bale-stock-entry/useDailyScanState");
  const api = installFakeApi();
  api.get(SCANS, [bale(1), bale(2, { is_deleted: true }), bale(3, { company_id: null })]);
  const queue = vi
    .spyOn(capture, "queueFactoryBrowserScan")
    .mockRejectedValue(Object.assign(new Error("saved"), { name: "OfflineQueued" }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useDailyScanState(), { wrapper });
  await waitFor(() => expect(result.current.totalBales).toBe(3));
  connectivity.setKnownOffline(true);
  return { result, queue, api };
}

afterEach(async () => {
  const connectivity = await import("@/lib/offline/connectivityState");
  connectivity.setKnownOffline(false);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Daily Scan without a connection", () => {
  it("keeps the scan on this device and does not count it yet", async () => {
    const { result, queue, api } = await openOffline();
    await act(() => result.current.handleScan(" ref-1 "));
    expect(queue).toHaveBeenCalledWith({
      scanType: "daily",
      companyId: 12,
      businessDate: today(),
      baleId: 1,
      referenceNumber: "REF-1",
    });
    expect(api.callsTo("POST", SCANS)).toHaveLength(0);
    expect(result.current.lastScan).toMatchObject({
      type: "warn",
      refCode: "REF-1",
      message: "Saved offline — pending verification (not counted as scanned yet)",
    });
    expect(result.current.scanned).toEqual([]);
    expect(result.current.scanning).toBe(false);
  });

  it.each([
    ["is not on the prepared day", "REF-9"],
    ["was deleted", "REF-2"],
    ["has no company to file it under", "REF-3"],
  ])("refuses a bale that %s", async (_case, code) => {
    const { result, queue, api } = await openOffline();
    await act(() => result.current.handleScan(code));
    expect(queue).not.toHaveBeenCalled();
    expect(api.callsTo("POST", SCANS)).toHaveLength(0);
    expect(result.current.lastScan).toMatchObject({
      type: "error",
      message: "Prepare this production day online first.",
    });
  });
});
