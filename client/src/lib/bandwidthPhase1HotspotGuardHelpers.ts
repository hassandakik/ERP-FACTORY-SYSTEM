// Extracted from ./bandwidthPhase1HotspotGuard.ts
import { companyReadCacheIdentity } from "./companyCacheScope";
import { factoryCatalogLanguageCacheVariant } from "./factoryCatalogCacheVariant";
import { type BandwidthCacheScope } from "./bandwidthInvalidationPolicy";

export type HotspotCacheRule = {
  pattern: RegExp;
  ttlMs: number;
  scope: BandwidthCacheScope;
  maxResponseBytes?: number;
};

export type CachedHotspotResponse = {
  response: Response;
  expiresAt: number;
  lastUsedAt: number;
  scope: BandwidthCacheScope;
};

/**
 * Keeps a deduplicated request alive for every caller that is still waiting on
 * it. The network fetch runs on this controller instead of the first caller's
 * signal, so one caller cancelling does not abort a request shared by another
 * caller. The real request is aborted only after every waiter abandons it.
 */
export class SharedRequestLifetime {
  readonly controller = new AbortController();
  private waiters = 0;
  private abandoned = 0;
  private disarmed = false;

  acquire(): void {
    this.waiters += 1;
  }

  get isAbandoned(): boolean {
    return this.controller.signal.aborted;
  }

  abandon(): void {
    this.abandoned += 1;
    if (this.disarmed || this.abandoned < this.waiters) return;
    this.disarmed = true;
    this.controller.abort();
  }

  disarm(): void {
    this.disarmed = true;
  }
}

export function forwardRequestInit(init: RequestInit | undefined, signal: AbortSignal): RequestInit {
  return { ...(init ?? {}), signal };
}

export function shouldBypass(input: RequestInfo | URL, init: RequestInit | undefined, headers: Headers): boolean {
  const cacheMode = init?.cache || (input instanceof Request ? input.cache : undefined);
  const cacheControl = headers.get("cache-control") || "";
  return (
    headers.has("range") ||
    headers.has("x-bypass-request-storm-guard") ||
    cacheMode === "no-store" ||
    cacheMode === "reload" ||
    cacheControl.includes("no-store") ||
    cacheControl.includes("no-cache")
  );
}

export function buildCacheKey(url: URL, headers: Headers): string {
  const varyHeaders = [
    "accept",
    "x-client-date",
    "x-company-id",
    "x-factory-company-id",
    "x-selected-company-id",
    "x-erp-company-id",
  ]
    .map((name) => `${name}=${headers.get(name) || ""}`)
    .join("|");
  return `${companyReadCacheIdentity()}|${url.toString()}|${varyHeaders}|${factoryCatalogLanguageCacheVariant(url, headers)}`;
}

export function waitUntilVisible(signal?: AbortSignal | null): Promise<void> {
  if (typeof document === "undefined" || document.visibilityState !== "hidden") return Promise.resolve();
  if (signal?.aborted) return Promise.reject(new DOMException("The operation was aborted.", "AbortError"));

  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      signal?.removeEventListener("abort", onAbort);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") return;
      cleanup();
      resolve();
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException("The operation was aborted.", "AbortError"));
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function cloneSharedResponse(
  request: Promise<Response>,
  signal?: AbortSignal | null,
  lifetime?: SharedRequestLifetime
): Promise<Response> {
  if (!signal) return (await request).clone();

  if (signal.aborted) {
    lifetime?.abandon();
    throw new DOMException("The operation was aborted.", "AbortError");
  }

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    const settle = (abandoned: boolean) => {
      if (settled) return false;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      if (abandoned) lifetime?.abandon();
      return true;
    };
    function onAbort() {
      if (settle(true)) reject(new DOMException("The operation was aborted.", "AbortError"));
    }
    signal.addEventListener("abort", onAbort, { once: true });
    request.then(
      (response) => {
        if (settle(false)) resolve(response.clone());
      },
      (error) => {
        if (settle(false)) reject(error);
      }
    );
  });
}
