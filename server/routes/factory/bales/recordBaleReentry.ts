type BaleReentry = {
  companyId: number;
  id: number;
  bale: Pick<typeof factoryBales.$inferSelect, "referenceNumber" | "totalCost" | "deletedAt">;
  physicalDeletion: { id: number };
  original: { id: number; stockItemId: number };
  currentItem: { id: number };
  reentryMovementIds: number[];
  locationId: number;
  reclassified: boolean;
  reason: string;
  actorId: string | null;
  actorName: string;
};
// Extracted from ./registerBaleRestoreToStockRoute.ts
import { toMoney } from "../../../lib/money";
import { writeAuditEvent } from "../../../services/audit/auditService";
import { recordFactoryStockValueEventTx } from "../../../services/factory/factoryStockValueEvents";
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { writeDaybookEntry } from "../../../services/factory/helpers/factoryRecordHelpers";
import { factoryBales } from "@shared/schema";

export async function recordBaleReentry(
  tx: import("../../../db").DbTransaction,
  {
    companyId,
    id,
    bale,
    physicalDeletion,
    original,
    currentItem,
    reentryMovementIds,
    locationId,
    reclassified,
    reason,
    actorId,
    actorName,
  }: BaleReentry
) {
  await recordFactoryStockValueEventTx(tx, {
    companyId,
    kind: "WASTE",
    amount: toMoney(bale.totalCost ?? 0),
    sourceType: "factory-bale-physical-reentry",
    sourceId: id,
  });
  await writeDaybookEntry(tx, {
    companyId,
    txDate: await companyBusinessDate(companyId, tx),
    txType: "BALE_REENTRY",
    referenceId: id,
    referenceTable: "factory_bales",
    description: `Bale ${bale.referenceNumber} restored to stock by ${actorName}. Reason: ${reason}`,
    createdBy: actorName,
    metaJson: JSON.stringify({
      baleId: id,
      referenceNumber: bale.referenceNumber,
      originalDeletionId: physicalDeletion.id,
      originalMovementId: original.id,
      reentryMovementIds,
      locationId,
      stockItemId: currentItem.id,
      originalStockItemId: original.stockItemId,
      reclassified,
      reason,
    }),
  });
  await writeAuditEvent(
    {
      userId: actorId || "unknown",
      username: actorName,
      companyId,
      action: "update",
      tableName: "factory_bales",
      recordId: id,
      recordIdentifier: bale.referenceNumber || `Bale #${id}`,
      changes: {
        status: { old: "DELETED", new: "IN_STOCK" },
        deletedAt: { old: bale.deletedAt, new: null },
        originalDeletionId: { new: physicalDeletion.id },
        reversedStockMovementId: { new: original.id },
        restoredStockItemId: { old: original.stockItemId, new: currentItem.id },
        reentryMovementIds: { new: reentryMovementIds },
        reason: { new: reason },
      },
    },
    tx
  );
}
