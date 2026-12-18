// Request parsing and response shaping for ./stockQueryRoutes.ts.

/** Drops bales tied to a finalized/dispatched/sold order and flags the rest by their live order links. */
export function availableBaleStockRows<B extends { id: number }>(bales: B[], orderStatuses: Map<number, Set<string>>) {
  const completedStatuses = ["FINALIZED", "DISPATCHED", "SOLD"];
  return bales
    .filter((bale) => !completedStatuses.some((status) => orderStatuses.get(bale.id)?.has(status)))
    .map((bale) => {
      const linkedStatuses = orderStatuses.get(bale.id);
      return {
        ...bale,
        lockedInLoading: linkedStatuses?.has("LOADING") ?? false,
        blockedByOrder: Boolean(linkedStatuses?.size),
      };
    });
}

export function parseArticleCodesQuery(raw: unknown): string[] {
  const rawCodes = (raw as string) || "";
  return rawCodes
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseLocationIdQuery(rawLocationId: unknown): number | null {
  const parsedLocationId = rawLocationId ? parseInt(rawLocationId as string) : null;
  return parsedLocationId != null && !isNaN(parsedLocationId) ? parsedLocationId : null;
}
