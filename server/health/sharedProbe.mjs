/**
 * Share one running probe between concurrent callers and reuse its result for
 * a short time. The readiness endpoint is public and polled every few seconds;
 * without this every call opened its own database connection.
 * A failed result is kept only briefly so recovery is noticed quickly.
 */
export function createSharedProbe(probe, { okTtlMs = 10_000, failedTtlMs = 2_000, now = Date.now } = {}) {
  let inFlight = null;
  let cached = null;
  return function sharedProbe() {
    if (cached && now() < cached.expiresAt) return Promise.resolve(cached.result);
    inFlight ??= Promise.resolve()
      .then(probe)
      .then((result) => {
        cached = { result, expiresAt: now() + (result?.ok === true ? okTtlMs : failedTtlMs) };
        return result;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
}
