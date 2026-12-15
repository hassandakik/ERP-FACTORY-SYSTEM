import type { CutoverBaseline } from "./supplierTransferPlan";
import { groupHistoricalStockConflicts, type HistoricalStockAssignment } from "./historicalOtwStockMapping";
import { planScopedHistoricalStock } from "./planScopedHistoricalStock";
import type {
  verifyLegacyPeriodicPurchase,
  verifyLegacySubsidiaryPurchase,
} from "./historicalPeriodicPurchaseEvidence";

type GroupCheckedRow = {
  stock: HistoricalStockAssignment[];
  sourcePoNumber: string | null;
  periodicEvidence:
    ReturnType<typeof verifyLegacyPeriodicPurchase> | ReturnType<typeof verifyLegacySubsidiaryPurchase> | null;
  heldReasons: string[];
};

type GroupCounts = { corrections: Map<number, number>; numbers: Map<string, number>; parents: Map<number, number> };

function bump<K>(counts: Map<K, number>, key: K) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function subsidiaryEvidence(row: GroupCheckedRow) {
  return row.periodicEvidence?.mode === "legacy-subsidiary-periodic" ? row.periodicEvidence : null;
}

function scopeDistinctStock(d: CutoverBaseline["data"]["documents"], properties: number, rows: GroupCheckedRow[]) {
  const scoped = planScopedHistoricalStock(
    d,
    properties,
    rows.flatMap((row) => row.stock)
  );
  for (const row of rows) row.stock = row.stock.map((a) => scoped.get(a.originalPoLineId) ?? a);
}

function groupCounts(rows: GroupCheckedRow[]): GroupCounts {
  const corrections = new Map<number, number>();
  for (const row of rows)
    for (const id of subsidiaryEvidence(row)?.localCorrectionVoucherIds ?? []) bump(corrections, id);
  const numbers = new Map<string, number>();
  const parents = new Map<number, number>();
  for (const row of rows) {
    if (row.sourcePoNumber !== null) bump(numbers, row.sourcePoNumber.trim().toLowerCase());
    const subsidiary = subsidiaryEvidence(row);
    if (subsidiary) bump(parents, subsidiary.parentVoucherId);
  }
  return { corrections, numbers, parents };
}

function holdSharedJournals(row: GroupCheckedRow, counts: GroupCounts, stockConflicts: Set<number>) {
  const subsidiary = subsidiaryEvidence(row);
  if (subsidiary?.localCorrectionVoucherIds.some((id) => (counts.corrections.get(id) ?? 0) > 1))
    row.heldReasons.push("shared-historical-correction-journal");
  if (row.stock.some((a) => stockConflicts.has(a.erpStockItemId)))
    row.heldReasons.push("group-stock-identity-conflict");
  if (row.sourcePoNumber !== null && (counts.numbers.get(row.sourcePoNumber.trim().toLowerCase()) ?? 0) > 1)
    row.heldReasons.push("group-source-po-number-collision");
  if (subsidiary && (counts.parents.get(subsidiary.parentVoucherId) ?? 0) > 1)
    row.heldReasons.push("shared-original-parent-journal");
  row.heldReasons.sort();
}

/** Group-wide holds across every selected row; mutates rows in place. */
export function holdHistoricalGroupConflicts(
  d: CutoverBaseline["data"]["documents"],
  properties: number,
  rows: GroupCheckedRow[],
  preserveDistinctCodes: boolean
) {
  // Check the entire selected set before creating any new source article or PO.
  if (preserveDistinctCodes) scopeDistinctStock(d, properties, rows);
  const stockConflicts = new Set(
    groupHistoricalStockConflicts(
      rows.flatMap((row) => row.stock),
      preserveDistinctCodes
    )
  );
  const counts = groupCounts(rows);
  for (const row of rows) holdSharedJournals(row, counts, stockConflicts);
}
