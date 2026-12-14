/**
 * Reconcile an existing user's saved sidebar order with the current pinned links.
 * Preserve the user's ordering, append newly introduced links, and discard stale,
 * malformed, or duplicate entries.
 */
export function reconcilePinnedOrder(saved: unknown, defaultUrls: readonly string[]): string[] {
  const allowed = new Set(defaultUrls);
  const seen = new Set<string>();
  const next: string[] = [];

  for (const url of [...(Array.isArray(saved) ? saved : []), ...defaultUrls]) {
    if (typeof url !== "string" || !allowed.has(url) || seen.has(url)) continue;
    seen.add(url);
    next.push(url);
  }

  for (const prefix of ["", "/properties"]) {
    const ledger = prefix + "/global-ledger";
    const agent = prefix + "/agents";
    if (!allowed.has(ledger) || !allowed.has(agent) ||
        (Array.isArray(saved) && saved.includes(ledger))) continue;
    const ledgerIndex = next.indexOf(ledger);
    if (ledgerIndex < 0) continue;
    next.splice(ledgerIndex, 1);
    next.splice(next.indexOf(agent) + 1, 0, ledger);
  }

  return next;
}
