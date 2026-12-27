import type { DbTransaction } from "../../../../db";
import { syncContainerCommissionJournalTx } from "../../containerCommissionJournal";
import { factoryContainers, factoryMixBatchSources } from "@shared/schema";
import { eq } from "drizzle-orm";
import { purgeFactoryRawStockTx } from "../../factory-stock-writes/factoryRawStockWrites";

export async function deleteOpeningStockTx(tx: DbTransaction, companyId: number, id: number, containerId: number) {
  // Safely detach: null out containerId on mix batch sources referencing this container
  await tx
    .update(factoryMixBatchSources)
    .set({ containerId: null })
    .where(eq(factoryMixBatchSources.containerId, containerId));

  // Delete the raw stock row
  await purgeFactoryRawStockTx(tx, { companyId, rawStockId: id });

  // Soft-delete the container by changing its status
  await tx.update(factoryContainers).set({ status: "DELETED" }).where(eq(factoryContainers.id, containerId));
  // Wave 14: its commission journal goes with the row.
  await syncContainerCommissionJournalTx(tx, companyId, containerId);
}
