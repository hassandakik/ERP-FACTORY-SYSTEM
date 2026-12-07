/**
 * The global fetch interceptor's final send: a GET that fails in transport, or
 * that the offline service worker answers with its 503, may be answered from a
 * verified offline snapshot. Every other outcome passes the real response (or
 * the real error) through unchanged.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const offline = vi.hoisted(() => ({
  readColdStartIdentityResponse: vi.fn((): Response | null => null),
  readPreparedOfflineResponse: vi.fn(async (): Promise<Response | null> => null),
  isServiceWorkerOfflineResponse: vi.fn(async () => false),
}));

vi.mock("@/lib/featureFlags", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  OFFLINE_MODE_ENABLED: true,
}));
vi.mock("@/lib/offline/offlineReadCache", () => offline);

import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { fetchWithCsrfFallback, type FetchWithCsrfFallbackArgs } from "@/lib/queryClientFetchWithCsrf";

function args(overrides: Partial<FetchWithCsrfFallbackArgs> = {}): FetchWithCsrfFallbackArgs {
  return {
    input: "/api/items?page=1",
    method: "GET",
    pathname: "/api/items",
    effectiveInit: undefined,
    readScope: captureCompanyReadSnapshot(),
    originalFetch: vi.fn(async () => new Response("live", { status: 200 })),
    applyReferenceMutation: vi.fn(async () => undefined),
    ...overrides,
  };
}

const cachedResponse = () => new Response("cached", { status: 200 });

beforeEach(() => {
  offline.readColdStartIdentityResponse.mockReset().mockReturnValue(null);
  offline.readPreparedOfflineResponse.mockReset().mockResolvedValue(null);
  offline.isServiceWorkerOfflineResponse.mockReset().mockResolvedValue(false);
});

describe("interceptor fallback send", () => {
  it("returns the live response and runs the cache update for it", async () => {
    const call = args();
    const response = await fetchWithCsrfFallback(call);

    expect(await response.text()).toBe("live");
    expect(call.applyReferenceMutation).toHaveBeenCalledWith(response);
    expect(offline.readPreparedOfflineResponse).not.toHaveBeenCalled();
  });

  it("answers a transport failure from the prepared offline snapshot", async () => {
    offline.readPreparedOfflineResponse.mockResolvedValue(cachedResponse());
    const call = args({ originalFetch: vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) });

    const response = await fetchWithCsrfFallback(call);

    expect(await response.text()).toBe("cached");
    expect(offline.readPreparedOfflineResponse).toHaveBeenCalledWith("GET", "/api/items?page=1");
    expect(call.applyReferenceMutation).not.toHaveBeenCalled();
  });

  it("prefers the sealed cold-start identity answer and treats a NetworkError like a transport failure", async () => {
    offline.readColdStartIdentityResponse.mockReturnValue(cachedResponse());
    const failure = new DOMException("offline", "NetworkError");
    const call = args({ readScope: null, originalFetch: vi.fn(async () => Promise.reject(failure)) });

    expect(await (await fetchWithCsrfFallback(call)).text()).toBe("cached");
    expect(offline.readPreparedOfflineResponse).not.toHaveBeenCalled();
  });

  it("rethrows a transport failure when no snapshot exists, the request was aborted, or it is not a read", async () => {
    const failure = new TypeError("Failed to fetch");
    const failing = vi.fn(async () => Promise.reject(failure));

    await expect(fetchWithCsrfFallback(args({ originalFetch: failing }))).rejects.toBe(failure);
    expect(offline.readPreparedOfflineResponse).toHaveBeenCalledTimes(1);
    offline.readPreparedOfflineResponse.mockClear();

    const controller = new AbortController();
    controller.abort();
    offline.readPreparedOfflineResponse.mockResolvedValue(cachedResponse());
    await expect(
      fetchWithCsrfFallback(args({ originalFetch: failing, effectiveInit: { signal: controller.signal } }))
    ).rejects.toBe(failure);
    await expect(fetchWithCsrfFallback(args({ originalFetch: failing, method: "POST" }))).rejects.toBe(failure);
    expect(offline.readPreparedOfflineResponse).not.toHaveBeenCalled();
  });

  it("never answers an ordinary error from the snapshot", async () => {
    offline.readPreparedOfflineResponse.mockResolvedValue(cachedResponse());
    const failure = new Error("boom");

    await expect(
      fetchWithCsrfFallback(args({ originalFetch: vi.fn(async () => Promise.reject(failure)) }))
    ).rejects.toBe(failure);
    expect(offline.readPreparedOfflineResponse).not.toHaveBeenCalled();
  });

  it("answers the offline service worker's 503 from the snapshot", async () => {
    offline.isServiceWorkerOfflineResponse.mockResolvedValue(true);
    offline.readPreparedOfflineResponse.mockResolvedValue(cachedResponse());
    const call = args({ originalFetch: vi.fn(async () => new Response("offline", { status: 503 })) });

    expect(await (await fetchWithCsrfFallback(call)).text()).toBe("cached");
  });

  it("passes a 503 through when it is a real server failure or no snapshot exists", async () => {
    const serverDown = vi.fn(async () => new Response("down", { status: 503 }));
    expect((await fetchWithCsrfFallback(args({ originalFetch: serverDown }))).status).toBe(503);

    offline.isServiceWorkerOfflineResponse.mockResolvedValue(true);
    const call = args({ originalFetch: serverDown });
    const response = await fetchWithCsrfFallback(call);
    expect(response.status).toBe(503);
    expect(call.applyReferenceMutation).toHaveBeenCalledWith(response);
  });

  it("retries a read through a deploy gateway error while the company scope stays current", async () => {
    vi.useFakeTimers();
    try {
      const gateway = () => new Response("<html>502</html>", { status: 502, headers: { "Content-Type": "text/html" } });
      const originalFetch = vi.fn(async () => new Response("live", { status: 200 }));
      originalFetch.mockResolvedValueOnce(gateway());
      const call = args({ input: new Request("http://localhost/api/items"), originalFetch });

      const pending = fetchWithCsrfFallback(call);
      await vi.advanceTimersByTimeAsync(2_000);

      expect(await (await pending).text()).toBe("live");
      expect(originalFetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
