import type { AccountStatementChunk } from "./accountStatementContinuousClient";

export function completeAccountStatement<T extends { entryId: number }>(pages: AccountStatementChunk<T>[]) {
  if (pages.length === 0 || pages.at(-1)?.hasMore) return { complete: false as const, transactions: [] as T[] };
  const first = pages[0];
  const transactions = pages.flatMap((page) => page.transactions);
  if (pages.some((page) => page.total !== first.total)) {
    throw new Error("Account statement changed while loading; refresh to get a consistent period.");
  }
  const identities = new Set(transactions.map((row) => row.entryId));
  if (transactions.length !== first.total || identities.size !== transactions.length) {
    throw new Error("Account statement is incomplete; refresh to load the full authorized period.");
  }
  return { complete: true as const, transactions };
}
