import { CHAT_UNREAD_COUNT_PATH, LOOKUP_READ_PATHS } from "./api/lookupReads.ts";

export async function withReadDeadline<T>(
  url: string,
  caller: AbortSignal | undefined,
  read: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  // Keep long-running reports on their existing five-minute budget.
  const path = url.split("?")[0];
  const lookup = LOOKUP_READ_PATHS.has(path);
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
        // The badge polls again automatically. Preserve the abort so it cannot raise a page error.
        if (path === CHAT_UNREAD_COUNT_PATH) throw controller.signal.reason;
        throw new Error(`Request timed out after ${limit / 1000} seconds: GET ${url}`, { cause: error });
      }
    } finally {
      clearTimeout(timer);
      caller?.removeEventListener("abort", cancel);
    }
  }
  throw new Error("Missing read deadline");
}
