import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { globalQueryCache } from "@/lib/globalQueryCache";
import { pingServer } from "@/contexts/ConnectivityContextHelpers";
import { subscribeBuildInfoChecks } from "@/buildInfoWatch";
import { pressingHourRow } from "@/pages/factory/bale-stock-entry/pressingHourIndex";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  globalQueryCache.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([true, false])("bounds abort recovery when still mounted = %s", async (mounted) => {
  const client = new QueryClient({ queryCache: globalQueryCache });
  const queryFn = vi.fn(async () => {
    throw new DOMException("stopped", "AbortError");
  });
  const observer = new QueryObserver(client, { queryKey: ["test"], queryFn, retry: false });
  const stop = observer.subscribe(() => undefined);
  await vi.advanceTimersByTimeAsync(1);
  if (!mounted) stop();
  await vi.advanceTimersByTimeAsync(500);
  expect(queryFn).toHaveBeenCalledTimes(mounted ? 2 : 1);
  stop();
});

it("shares concurrent health checks and retries after failure", async () => {
  const network = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", network);
  expect(await Promise.all([pingServer(), pingServer()])).toEqual([false, false]);
  expect(await pingServer()).toBe(true);
  expect(network).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it("coalesces focus and visibility but honors explicit update events", () => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const check = vi.fn().mockResolvedValue(undefined);
  const stop = subscribeBuildInfoChecks(check);
  vi.advanceTimersByTime(10000);
  window.dispatchEvent(new Event("focus"));
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("erp:check-build-info"));
  expect(check).toHaveBeenCalledTimes(3);
  stop();
});

it("preserves the first worker entry per hour and replaces old snapshots", () => {
  const row = { hourStart: "07", userId: "A", kg: "20", bales: 1 };
  const updated = { ...row, kg: "30" };
  const hours = [row, updated];
  expect(pressingHourRow(hours, "07", "A")).toBe(row);
  expect(pressingHourRow(hours, "07", "B")).toBeUndefined();
  expect(pressingHourRow([updated], "07", "A")).toBe(updated);
});
