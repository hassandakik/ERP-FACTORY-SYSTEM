import { matchLocationByName, type TargetQtyResult } from "../services/stock-transfer-analysis/stockTransferAnalysis";

/**
 * Shared steps of the two multi-source, target-quantity stock transfer chat
 * routes (./earlyMultiSourceTransfer.ts and ./buildStockTransferDraftsMultiSource.ts).
 */

/**
 * Resolves the source location names of a multi-source, target-quantity stock
 * transfer and splits them into usable sources and sources that are the same
 * as the destination.
 */
export async function resolveMultiSourceLocations(companyId: number, sourceNames: string[], destinationId: number) {
  const sourceMatches = await Promise.all(sourceNames.map((n) => matchLocationByName(companyId, n)));
  const matchedSources: { id: number; name: string }[] = [];
  const unresolvedSources: string[] = [];
  sourceMatches.forEach((m, idx) => {
    if (m.matched) matchedSources.push(m.matched);
    else unresolvedSources.push(sourceNames[idx]);
  });

  const usableSources = matchedSources.filter((s) => s.id !== destinationId);
  const sameAsDestination = matchedSources.filter((s) => s.id === destinationId);
  return { matchedSources, unresolvedSources, usableSources, sameAsDestination };
}

/** One transfer draft per source location the target-quantity analysis drew from. */
export function multiSourceDraftsPayload(
  ctx: TargetQtyResult,
  options: {
    dateStr: string;
    destinationName: string;
    onlyDestinationStockGroups: boolean;
    optional: boolean;
    targetQty: number;
    missingNote: string;
  }
) {
  const { dateStr, destinationName, onlyDestinationStockGroups, optional, targetQty, missingNote } = options;
  return ctx.drafts.map((d) => ({
    date: dateStr,
    sourceLocationId: d.sourceLocationId,
    sourceLocationName: d.sourceLocationName,
    destinationLocationId: d.destinationLocationId,
    destinationLocationName: d.destinationLocationName,
    notes: onlyDestinationStockGroups
      ? `Auto-selected using stock groups already carried at ${destinationName}.`
      : undefined,
    optional,
    analysisSummary: ctx.shortfall
      ? `Only ${ctx.achievedQty} eligible bale(s)/item(s) found out of requested ${targetQty}${missingNote}.`
      : missingNote
        ? `Note:${missingNote}.`
        : undefined,
    items: d.items.map((i) => ({
      stockItemId: i.stockItemId,
      stockItemName: i.stockItemName,
      stockItemCode: i.stockItemCode,
      quantity: i.quantity,
      currentStock: i.currentStock,
      destinationQty: i.destinationQty,
      reason: i.reason,
    })),
  }));
}
