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

/** Group-wide holds across every selected row; mutates rows in place. */
export function holdHistoricalGroupConflicts(
  d: CutoverBaseline["data"]["documents"],
  properties: number,
  rows: GroupCheckedRow[],
  preserveDistinctCodes: boolean
) {
  // Check the entire selected set before creating any new source article or PO.
  if (preserveDistinctCodes) {
    const scoped = planScopedHistoricalStock(
      d,
      properties,
      rows.flatMap((row) => row.stock)
    );
    for (const row of rows) row.stock = row.stock.map((a) => scoped.get(a.originalPoLineId) ?? a);
  }
  const stockConflicts = new Set(
    groupHistoricalStockConflicts(
      rows.flatMap((row) => row.stock),
      preserveDistinctCodes
    )
  );
  const correctionCounts = new Map<number, number>();
  for (const row of rows)
    if (row.periodicEvidence?.mode === "legacy-subsidiary-periodic")
      for (const id of row.periodicEvidence.localCorrectionVoucherIds)
        correctionCounts.set(id, (correctionCounts.get(id) ?? 0) + 1);
  const numberCounts = new Map<string, number>();
  const parentCounts = new Map<number, number>();
  for (const row of rows) {
    if (row.sourcePoNumber !== null) {
      const key = row.sourcePoNumber.trim().toLowerCase();
      numberCounts.set(key, (numberCounts.get(key) ?? 0) + 1);
    }
    if (row.periodicEvidence?.mode === "legacy-subsidiary-periodic") {
      const id = row.periodicEvidence.parentVoucherId;
      parentCounts.set(id, (parentCounts.get(id) ?? 0) + 1);
    }
  }
  for (const row of rows) {
    if (
      row.periodicEvidence?.mode === "legacy-subsidiary-periodic" &&
      row.periodicEvidence.localCorrectionVoucherIds.some((id) => (correctionCounts.get(id) ?? 0) > 1)
    )
      row.heldReasons.push("shared-historical-correction-journal");
    if (row.stock.some((a) => stockConflicts.has(a.erpStockItemId)))
      row.heldReasons.push("group-stock-identity-conflict");
    if (row.sourcePoNumber !== null && (numberCounts.get(row.sourcePoNumber.trim().toLowerCase()) ?? 0) > 1)
      row.heldReasons.push("group-source-po-number-collision");
    if (
      row.periodicEvidence?.mode === "legacy-subsidiary-periodic" &&
      (parentCounts.get(row.periodicEvidence.parentVoucherId) ?? 0) > 1
    )
      row.heldReasons.push("shared-original-parent-journal");
    row.heldReasons.sort();
  }
}
