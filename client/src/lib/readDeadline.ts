// Keep long-running reports on their existing five-minute budget.
const lookupPaths = new Set([
  "/api/ledger-accounts",
  "/api/bank-accounts",
  "/api/chat/unread-count",
]);

export async function withReadDeadline<T>(
  url: string,
  caller: AbortSignal | undefined,
  read: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const lookup = lookupPaths.has(url.split("?")[0]);
  const limits = lookup ? [12_000, 30_000] : [300_000];
  for (const limit of limits) {
    caller?.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    caller?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, limit);
    try {
      const result = await read(controller.signal);
      controller.signal.throwIfAborted();
      return result;
    } catch (error) {
      caller?.throwIfAborted();
      if (!controller.signal.aborted) throw error;
      if (limit === limits.at(-1)) {
        throw new Error(`Request timed out after ${limit / 1000} seconds: GET ${url}`, { cause: error });
      }
    } finally {
      clearTimeout(timer);
      caller?.removeEventListener("abort", cancel);
    }
  }
  throw new Error("Missing read deadline");
}
