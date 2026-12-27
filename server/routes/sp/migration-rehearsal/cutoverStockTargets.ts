import { pn } from "./spMigrationRehearsalCommon";
import {
  exactInventoryValue,
  numbersDiffer,
  type VerificationIssue,
} from "../../../services/sp/migration-rehearsal/spMigrationFinalCutoverPolicy";
import { type InventoryPlanEntry } from "../../../services/sp/migration-rehearsal/spMigrationFinalCutoverInventoryHelpers";

export function indexCutoverTargets(
  targetRows: Record<string, unknown>[],
  blockers: VerificationIssue[],
  plannedByTargetKey: Map<string, InventoryPlanEntry>
) {
  const targetByKey = new Map();
  for (const targetRow of targetRows) {
    const key = `${pn(targetRow.stock_item_id)}:${pn(targetRow.location_id)}`;
    if (targetByKey.has(key)) {
      blockers.push({
        code: "DUPLICATE_TARGET_INVENTORY",
        message: `Target contains duplicate inventory rows for stock item ${targetRow.stock_item_id}, location ${targetRow.location_id}.`,
        detail: { targetKey: key },
      });
      continue;
    }
    targetByKey.set(key, targetRow);
  }

  const entries: InventoryPlanEntry[] = [];
  for (const [targetKey, entry] of plannedByTargetKey.entries()) {
    const target = targetByKey.get(targetKey);
    entry.targetInventoryId = target ? pn(target.id) : null;
    entry.beforeQuantity = pn(target?.quantity);
    entry.beforeAverageRate = pn(target?.average_rate);
    entry.beforeTotalValue = exactInventoryValue(target?.quantity, target?.average_rate, target?.total_value);
    entry.createdTargetInventory = !target;
    entry.changed =
      !target ||
      numbersDiffer(entry.beforeQuantity, entry.afterQuantity, 0.0001) ||
      numbersDiffer(entry.beforeAverageRate, entry.afterAverageRate, 0.000001) ||
      numbersDiffer(entry.beforeTotalValue, entry.afterTotalValue, 0.01);
    entries.push(entry);
  }
  return { targetByKey, entries };
}
