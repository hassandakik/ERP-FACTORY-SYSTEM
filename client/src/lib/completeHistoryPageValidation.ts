export type CompleteHistoryPage<T, M = unknown> = {
  companyId: number; snapshotToken: string; offset: number; total: number;
  items: T[]; nextOffset: number | null; metadata: M | null;
};

export function validateCompleteHistoryPage<T, M>(
  value: unknown, expected: { companyId: number; offset: number; token?: string; total?: number }
): CompleteHistoryPage<T, M> {
  if (!value || typeof value !== "object") throw new Error("Invalid history response");
  const page = value as CompleteHistoryPage<T, M>;
  if (page.companyId !== expected.companyId || typeof page.snapshotToken !== "string" || !page.snapshotToken ||
      page.offset !== expected.offset || !Number.isSafeInteger(page.total) || page.total < 0 || page.total > 250_000 ||
      !Array.isArray(page.items) || page.items.length > 1000 || page.offset + page.items.length > page.total ||
      (expected.token !== undefined && page.snapshotToken !== expected.token) ||
      (expected.total !== undefined && page.total !== expected.total))
    throw new Error("History scope or snapshot changed; reload the report");
  const end = page.offset + page.items.length;
  if (end === page.total ? page.nextOffset !== null : (!page.items.length || page.nextOffset !== end))
    throw new Error("History page is incomplete or inconsistent; reload the report");
  return page;
}

export function appendUniqueHistoryRows<T>(target: T[], seen: Set<string>, rows: readonly T[], key: (row: T) => string): void {
  for (const row of rows) {
    const id = key(row);
    if (typeof id !== "string" || !id || seen.has(id)) throw new Error("Duplicate or invalid history row; reload the report");
    seen.add(id);
    target.push(row);
  }
}
