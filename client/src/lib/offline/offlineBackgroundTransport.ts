/**
 * Keep background reads on the real transport, not the offline fallback.
 * Only the existing window.fetch interceptor supplies this function.
 * Background callers use same-origin GETs with credentials and no-store.
 */
let transport: typeof fetch | null = null;
export function installOfflineBackgroundTransport(fetcher: typeof fetch): void {
  transport = fetcher;
}
export function getOfflineBackgroundTransport(): typeof fetch | null {
  return transport;
}
