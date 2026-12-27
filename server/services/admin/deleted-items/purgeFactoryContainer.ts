import { db, type DbTransaction } from "../../../db";
import { sql, eq, and } from "drizzle-orm";
import {
  factoryContainers,
  factoryWasteEntries,
  factoryDutyAuditLog,
  factoryFxAllocations,
  factoryContainerCommissions,
  factoryMixBatchSources,
  factoryRawStock,
} from "@shared/schema";
import { snapshotRow } from "./permanent-delete-helpers";

interface PurgeFactoryContainerInput {
  itemId: number;
  companyId: number;
  audit: (
    tx: DbTransaction,
    tableName: string,
    row: Record<string, unknown> | null,
    dependents?: Record<string, unknown>
  ) => Promise<void>;
}

export function purgeFactoryContainer({ itemId, companyId, audit }: PurgeFactoryContainerInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT 1 FROM ${factoryContainers} t WHERE t.id = ${itemId} FOR UPDATE`);
    const row = await snapshotRow(tx, factoryContainers, itemId);
    const ids = (rows: { id: number }[]) => rows.map((r) => r.id);
    const dependents = {
      wasteEntryIds: ids(
        await tx
          .delete(factoryWasteEntries)
          .where(eq(factoryWasteEntries.containerId, itemId))
          .returning({ id: factoryWasteEntries.id })
      ),
      dutyAuditLogIds: ids(
        await tx
          .delete(factoryDutyAuditLog)
          .where(eq(factoryDutyAuditLog.containerId, itemId))
          .returning({ id: factoryDutyAuditLog.id })
      ),
      fxAllocationIds: ids(
        await tx
          .delete(factoryFxAllocations)
          .where(eq(factoryFxAllocations.containerId, itemId))
          .returning({ id: factoryFxAllocations.id })
      ),
      commissionIds: ids(
        await tx
          .delete(factoryContainerCommissions)
          .where(eq(factoryContainerCommissions.containerId, itemId))
          .returning({ id: factoryContainerCommissions.id })
      ),
      // mix_batch_sources refs both container and raw_stock — delete before raw_stock
      mixBatchSourceIds: ids(
        await tx
          .delete(factoryMixBatchSources)
          .where(eq(factoryMixBatchSources.containerId, itemId))
          .returning({ id: factoryMixBatchSources.id })
      ),
      rawStockIds: ids(
        await tx
          .delete(factoryRawStock)
          .where(eq(factoryRawStock.containerId, itemId))
          .returning({ id: factoryRawStock.id })
      ),
    };
    await tx
      .delete(factoryContainers)
      .where(and(eq(factoryContainers.id, itemId), eq(factoryContainers.companyId, companyId)));
    await audit(tx, "factory_containers", row, dependents);
  });
}
