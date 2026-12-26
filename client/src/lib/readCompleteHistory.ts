import { panelsText } from "@/i18n/catalog/panels";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "./companyCacheScope";
import { appendUniqueHistoryRows, validateCompleteHistoryPage } from "./completeHistoryPageValidation";

/** Never publish rows until the entire same-company snapshot has been read. */
export async function readCompleteHistory<T, M = unknown>(
  url: string,
  companyId: number,
  key: (row: T) => string,
  signal?: AbortSignal
): Promise<{ items: T[]; metadata: M | null }> {
  const scope = captureCompanyReadSnapshot();
  const parsed = new URL(url, window.location.origin);
  if (parsed.origin !== window.location.origin) throw new Error("Invalid history endpoint");
  parsed.searchParams.set("history", "complete");
  parsed.searchParams.set("historyCompanyId", String(companyId));
  parsed.searchParams.set("historyLimit", "1000");
  const items: T[] = [],
    seen = new Set<string>();
  let token: string | undefined,
    total: number | undefined,
    metadata: M | null = null,
    offset = 0;
  for (;;) {
    assertCompanyReadSnapshot(scope);
    if (signal?.aborted) throw new DOMException("History request cancelled", "AbortError");
    parsed.searchParams.set("historyOffset", String(offset));
    if (token) parsed.searchParams.set("historyToken", token);
    const response = await fetch(parsed.pathname + parsed.search, {
      credentials: "include",
      cache: "no-store",
      signal,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || panelsText("panels.completeHistoryFailed"));
    }
    const value: unknown = await response.json();
    assertCompanyReadSnapshot(scope);
    if (signal?.aborted) throw new DOMException("History request cancelled", "AbortError");
    const page = validateCompleteHistoryPage<T, M>(value, { companyId, offset, token, total });
    if (offset === 0) metadata = page.metadata;
    token = page.snapshotToken;
    total = page.total;
    appendUniqueHistoryRows(items, seen, page.items, key);
    if (page.nextOffset === null) {
      if (items.length !== total) throw new Error("Complete history count does not match");
      return { items, metadata };
    }
    offset = page.nextOffset;
  }
}
