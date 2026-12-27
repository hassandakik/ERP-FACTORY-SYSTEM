import { db } from "../../db";
import { baleTransferItems, productionBales, baleTransfers } from "@shared/schema";
import { eq, sql, and } from "drizzle-orm";

interface DeleteBaleTransferInput {
  transferId: number;
  transfer: { sourceLocationId: number };
  companyId: number;
}

export function deleteBaleTransfer({ transferId, transfer, companyId }: DeleteBaleTransferInput) {
  return db.transaction(async (tx) => {
    const items = await tx.select().from(baleTransferItems).where(eq(baleTransferItems.transferId, transferId));

    for (const item of items) {
      await tx
        .update(productionBales)
        .set({
          locationId: transfer.sourceLocationId,
          updatedAt: sql`now()`,
        })
        .where(and(eq(productionBales.id, item.productionBaleId), eq(productionBales.companyId, companyId)));
    }

    await tx.delete(baleTransferItems).where(eq(baleTransferItems.transferId, transferId));
    await tx.delete(baleTransfers).where(eq(baleTransfers.id, transferId));
  });
}
