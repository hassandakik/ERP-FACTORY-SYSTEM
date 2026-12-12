import { QueryClient, type QueryFunctionContext } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { differenceNetProfitSection } from "@/pages/netprofitdetails/differenceNetProfitSection";
import { activateCompanyCacheScope } from "@/lib/companyCacheScope";
import { loadNetProfitSnapshots } from "@/pages/netprofitdetails/loadNetProfitSnapshots";

const context = (signal = new AbortController().signal): QueryFunctionContext => ({
  client: new QueryClient(),
  queryKey: ["/api/stats/net-profit", 42],
  signal,
  meta: undefined,
});

beforeEach(() => activateCompanyCacheScope(42));
afterEach(() => vi.unstubAllGlobals());

describe("Net Profit detail period requests", () => {
  it("requests one live report without the hidden reconciliation", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ netProfit: 120 }));
    vi.stubGlobal("fetch", fetch);
    const [closing, opening] = await loadNetProfitSnapshots(context(), "", "", false);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/api/stats/net-profit?stockAdjustments=1"]);
    expect(closing.netProfit).toBe(120);
    expect(opening).toBeUndefined();
  });

  it("requests the developer opening balance after the closing succeeds", async () => {
    const closing = Promise.withResolvers<Response>();
    const fetch = vi
      .fn()
      .mockReturnValueOnce(closing.promise)
      .mockResolvedValueOnce(Response.json({ netProfit: 100 }));
    vi.stubGlobal("fetch", fetch);
    const snapshots = loadNetProfitSnapshots(context(), "2024-03-01", "2024-03-31", true);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/stats/net-profit?stockAdjustments=1&reconcile=1&toDate=2024-03-31",
    ]);
    closing.resolve(Response.json({ netProfit: 120 }));
    expect((await snapshots).map((x) => x?.netProfit)).toEqual([120, 100]);
    expect(fetch.mock.calls[1][0]).toBe(
      "/api/stats/net-profit?stockAdjustments=1&reconcile=1&baselineOpening=1&toDate=2024-02-29"
    );
  });

  it("skips the opening snapshot when the closing read fails", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("report failed"));
    vi.stubGlobal("fetch", fetch);
    await expect(loadNetProfitSnapshots(context(), "2026-06-01", "2026-06-30", false)).rejects.toThrow("report failed");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("discards an aborted period and a company switch without queuing an opening read", async () => {
    const controller = new AbortController();
    const reply = Promise.withResolvers<Response>();
    const fetch = vi.fn().mockReturnValueOnce(reply.promise);
    vi.stubGlobal("fetch", fetch);
    const snapshots = loadNetProfitSnapshots(context(controller.signal), "2026-06-01", "2026-06-30", false);
    controller.abort();
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    reply.resolve(Response.json({ netProfit: 99 }));
    await expect(snapshots).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).toHaveBeenCalledTimes(1);

    const body = Promise.withResolvers<unknown>();
    fetch.mockResolvedValueOnce({ ok: true, json: () => body.promise });
    const next = loadNetProfitSnapshots(context(), "2026-01-01", "2026-01-30", false);
    await Promise.resolve();
    activateCompanyCacheScope(43);
    body.resolve({ netProfit: 101 });
    await expect(next).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("Net Profit period differences", () => {
  it("indexes opening categories once, preserves repeated names and keeps closing order", () => {
    const reads = vi.fn();
    const openingBreakdown = Array.from({ length: 200 }, (_, index) => ({
      get name() {
        reads();
        return "Category " + index;
      },
      value: index + 1,
    }));
    openingBreakdown.push({ name: "Category 0", value: 1000 });
    const closingBreakdown = [
      ...openingBreakdown
        .slice(0, 200)
        .reverse()
        .map(({ name }) => ({ name, value: 250 })),
      { name: "Category 0", value: 500 },
      { name: "new", value: 23 },
    ];
    reads.mockClear();
    const delta = differenceNetProfitSection(
      { total: 11, accounts: [], breakdown: closingBreakdown },
      { total: 1, accounts: [], breakdown: openingBreakdown }
    );
    expect(reads.mock.calls.length).toBeLessThanOrEqual(400);
    expect(delta.total).toBe(10);
    expect(delta.breakdown.map((x) => x.name)).toEqual(closingBreakdown.map((x) => x.name));
    expect(delta.breakdown.slice(-3).map((x) => x.value)).toEqual([249, 499, 23]);
  });
});
