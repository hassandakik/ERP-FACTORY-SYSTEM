// Extracted from ./reportsLegacy.ts
import type { BaleDetail } from "./types";
import { type StockEntryHistoryReportsInput } from "./createStockEntryHistoryReportsStep1";

export async function handleExportWorkerPDFStep1(
  filteredGroups: StockEntryHistoryReportsInput["filteredGroups"],
  fetchGroupsWithBales: StockEntryHistoryReportsInput["fetchGroupsWithBales"]
) {
  if (filteredGroups.length === 0) return { done: true as const, value: undefined };

  // In lite mode, fetch full bale data for the per-worker PDF.
  const groupsWithBales = await fetchGroupsWithBales();

  // Collect all bales across all groups
  const allBales: BaleDetail[] = groupsWithBales.flatMap((g) => g.bales);

  // Group bales by worker
  const byWorker = new Map<string, BaleDetail[]>();
  for (const b of allBales) {
    const w = b.workerName || "Unassigned";
    if (!byWorker.has(w)) byWorker.set(w, []);
    byWorker.get(w)!.push(b);
  }

  // Sort workers alphabetically
  const sortedWorkers = Array.from(byWorker.keys()).sort((a, b) => a.localeCompare(b, "ar"));
  return { done: false as const, byWorker, sortedWorkers };
}
