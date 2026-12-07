/**
 * Render can return an HTML proxy error while replacing a disk-backed instance.
 * Recover safe API reads without replaying any write or masking application JSON
 * errors, offline-worker responses, auth failures, or real HTTP 500s.
 */
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 12000];

function isDeployGatewayResponse(response: Response): boolean {
  return (
    [502, 503, 504].includes(response.status) &&
    (response.headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")
  );
}

function abortableDelay(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    const abort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

export async function recoverDeploymentRead(options: {
  send: () => Promise<Response>;
  method: string;
  pathname: string | null;
  signal?: AbortSignal | null;
  assertCurrent?: () => void;
  online?: () => boolean;
  delay?: (ms: number, signal?: AbortSignal | null) => Promise<void>;
}): Promise<Response> {
  const { send, method, pathname, signal, assertCurrent, online, delay = abortableDelay } = options;
  let response = await send();
  if (method !== "GET" || !pathname?.startsWith("/api/")) return response;
  for (const ms of RETRY_DELAYS_MS) {
    assertCurrent?.();
    if (!isDeployGatewayResponse(response) || online?.() === false || signal?.aborted) return response;
    // Add jitter so open tabs do not all hit the replacement instance together.
    await delay(ms + Math.floor(Math.random() * 300), signal);
    assertCurrent?.();
    if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
    if (online?.() === false) return response;
    void response.body?.cancel().catch(() => undefined);
    response = await send();
  }
  assertCurrent?.();
  return response;
}
