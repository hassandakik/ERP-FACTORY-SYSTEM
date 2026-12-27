/**
 * One authoritative physical-bale deletion transaction for ALL factory entry
 * points. The caller must acquire the company Priority Scan advisory lock
 * before calling this helper. No inventory writes are allowed outside this
 * transaction; the physical bale, order links, scan reversals, canonical
 * movement and daybook must commit or fail as a single unit.
 */
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { formatFactoryBaleRemovalDescription } from "@shared/factoryBaleRemovalDescription";

import { recordFactoryStockValueEventTx } from "../../../services/factory/factoryStockValueEvents";
import { writeDaybookEntry } from "../../../services/factory/helpers/factoryRecordHelpers";
import {
  reactivateAutoCompletedPriorityLoadingsLockedTx,
  type PriorityScanTransaction,
} from "../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import {
  prepareBalesForPhysicalDeletionTx,
  type PhysicalBaleDeletionArgs,
} from "../../../services/factory/stock/prepareBalesForPhysicalDeletionTx";
export {
  PhysicalBaleDeletionError,
  type PhysicalBaleDeletionArgs,
} from "../../../services/factory/stock/prepareBalesForPhysicalDeletionTx";
import { removePhysicalBalesTx, type DeletedPhysicalBale } from "../../../services/factory/stock/removePhysicalBalesTx";
export type { DeletedPhysicalBale } from "../../../services/factory/stock/removePhysicalBalesTx";

/**
 * Queue lock must already be held. Explicitly reject duplicates, deleted
 * records, wrong-company IDs and finalized loading links rather than
 * acknowledging a partial batch.
 */
export async function deletePhysicalFactoryBalesTx(
  tx: PriorityScanTransaction,
  args: PhysicalBaleDeletionArgs
): Promise<DeletedPhysicalBale[]> {
  const balesForPhysicalDeletion = await prepareBalesForPhysicalDeletionTx(args, tx);
  const { companyId, baleIds, actorId, actorName, reason, original, writtenOffCost } = balesForPhysicalDeletion;
  const removedBales = await removePhysicalBalesTx({ baleIds, original, companyId, actorName, actorId, reason }, tx);
  const { affectedOrderIds, inventoryEffects, removed } = removedBales;

  await recordFactoryStockValueEventTx(tx, {
    companyId,
    kind: "WASTE",
    amount: writtenOffCost.negated(),
    sourceType: "factory-bale-removal",
    sourceId: removed.map((bale) => bale.id).join(","),
  });

  // All linked bales are now deleted. Reopen every affected auto-completed
  // loading together; old allocations on other orders are never retargeted.
  await reactivateAutoCompletedPriorityLoadingsLockedTx(tx, companyId, [...affectedOrderIds]);

  const metaJson = JSON.stringify({
    bales: removed.map((b) => ({
      id: b.id,
      ref: b.referenceNumber,
      productName: b.productName || b.articleCode || "Unknown",
      weightKg: b.weightKg,
      status: "DELETED",
      erpInventoryAdjusted: inventoryEffects.get(b.id) === true,
    })),
    actorId,
    actorName,
    reason,
  });
  // Phase 21 (B): dated by the company's business date (its timezone), not the
  // date the client sent, which was written unvalidated.
  await writeDaybookEntry(tx, {
    companyId,
    txDate: await companyBusinessDate(companyId, tx),
    txType: "BALE_REMOVAL",
    description: formatFactoryBaleRemovalDescription({
      references: removed.map((bale) => bale.referenceNumber || String(bale.id)),
      username: actorName,
      reason,
    }),
    metaJson,
  });
  return removed;
}
