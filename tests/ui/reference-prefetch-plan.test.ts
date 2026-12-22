import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelReferencePrefetch,
  referencePrefetchUrls,
  scheduleReferencePrefetch,
} from "@/contexts/referencePrefetchPlan";

describe("reference prefetch plan", () => {
  it("prefetches the ERP reference lists for ERP and Retail, without the employee balance list", () => {
    for (const type of ["erp", "retail"] as const) {
      const urls = referencePrefetchUrls(type, "Admin");
      expect(urls).toEqual(expect.arrayContaining(["/api/suppliers", "/api/customers", "/api/locations"]));
      expect(urls).not.toContain("/api/employees");
    }
  });

  it("prefetches only what the Factory, Supplier Partner and Properties workspaces read", () => {
    expect(referencePrefetchUrls("factory", "Admin")).toEqual(["/api/locations"]);
    expect(referencePrefetchUrls("factory_v2", "Admin")).toEqual(["/api/locations"]);
    expect(referencePrefetchUrls("supplier_partner", "Admin")).toEqual(["/api/locations"]);
    expect(referencePrefetchUrls("properties", "Admin")).toEqual([]);
  });

  it("prefetches nothing for POS terminals, which the server refuses", () => {
    expect(referencePrefetchUrls("erp", "POS")).toEqual([]);
  });
});

describe("scheduleReferencePrefetch", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cancelReferencePrefetch();
    vi.useRealTimers();
  });

  it("waits for the foreground page to settle, then fetches at most two lists at a time", async () => {
    const client = new QueryClient();
    let foreground = 1;
    vi.spyOn(client, "isFetching").mockImplementation(() => foreground);
    let inFlight = 0;
    let peak = 0;
    const prefetch = vi.spyOn(client, "prefetchQuery").mockImplementation(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 10));
      inFlight -= 1;
    });

    const done = scheduleReferencePrefetch(client, 7, "erp", "Admin");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(prefetch).not.toHaveBeenCalled();

    foreground = 0;
    await vi.advanceTimersByTimeAsync(5_000);
    await done;
    expect(prefetch).toHaveBeenCalledTimes(referencePrefetchUrls("erp", "Admin").length);
    expect(prefetch.mock.calls[0][0].queryKey).toEqual(expect.arrayContaining([7]));
    expect(peak).toBe(2);
  });

  it("drops a scheduled prefetch when another company is selected first", async () => {
    const client = new QueryClient();
    vi.spyOn(client, "isFetching").mockReturnValue(0);
    const prefetch = vi.spyOn(client, "prefetchQuery").mockResolvedValue(undefined);

    void scheduleReferencePrefetch(client, 7, "erp", "Admin");
    const second = scheduleReferencePrefetch(client, 8, "factory", "Admin");
    await vi.advanceTimersByTimeAsync(5_000);
    await second;
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(prefetch.mock.calls[0][0].queryKey).toEqual(expect.arrayContaining([8]));
  });
});
