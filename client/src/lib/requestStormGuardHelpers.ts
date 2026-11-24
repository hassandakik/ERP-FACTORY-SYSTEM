// Extracted from ./requestStormGuard.ts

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

/**
 * Tracks how many callers still want a shared in-flight GET. The underlying
 * fetch runs on a controller of our own rather than on the first caller's
 * signal: otherwise a caller that cancels (a React Query key change, a company
 * switch, an unmount) aborts the network request that later, still-live callers
 * are waiting on, and they receive an AbortError for a request they never
 * cancelled. The real request is aborted only when every caller has abandoned
 * it, and never once a response exists — aborting after the headers arrive
 * tears down the body stream the caller is about to read.

 */
export class SharedRequestLifetime {
  readonly controller = new AbortController();
  private waiters = 0;
  private abandoned = 0;
  private disarmed = false;

  acquire(): void {
    this.waiters += 1;
  }

  /** True once the shared request has been abandoned; it can no longer be joined. */
  get isAbandoned(): boolean {
    return this.controller.signal.aborted;
  }

  /** A caller cancelled. Only a fully abandoned request is aborted. */
  abandon(): void {
    this.abandoned += 1;
    if (this.disarmed || this.abandoned < this.waiters) return;
    this.disarmed = true;
    this.controller.abort();
  }

  /** The request produced a response (or failed on its own); never abort it now. */
  disarm(): void {
    this.disarmed = true;
  }
}

export async function waitForSharedResponse(
  promise: Promise<Response>,
  signal?: AbortSignal | null,
  lifetime?: SharedRequestLifetime
): Promise<Response> {
  if (!signal) return (await promise).clone();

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

    promise.then(
      (response) => {
        if (settle(false)) resolve(response.clone());
      },
      (error) => {
        if (settle(false)) reject(error);
      }
    );
  });
}
