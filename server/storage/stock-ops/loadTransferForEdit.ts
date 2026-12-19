import { eq } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import * as schema from "@shared/schema";
import { assertNoBaleMirrorMovementTx } from "../../services/accounting/perpetualInventory/cutoverRefusal";

export async function loadTransferForEdit(
  tx: DbTransaction,
  id: number,
  items: ReadonlyArray<{ stockItemId: number }>
) {
  const [existingTransfer] = await tx
    .select()
    .from(schema.stockTransferVouchers)
    .where(eq(schema.stockTransferVouchers.id, id));
  if (!existingTransfer) throw new Error(`Stock transfer ${id} not found`);

  const [voucher] = await tx.select().from(schema.vouchers).where(eq(schema.vouchers.id, existingTransfer.voucherId));
  if (!voucher) throw new Error(`Voucher ${existingTransfer.voucherId} not found`);
  const isOptional = voucher.optional;
  // Wave 11: a factory bale-mirror item is moved in the factory after the cut-over.
  if (!isOptional) {
    await assertNoBaleMirrorMovementTx(
      tx,
      voucher.companyId,
      items.map((item) => item.stockItemId),
      "stock-transfer-edit"
    );
  }

  const existingItems = await tx
    .select()
    .from(schema.stockTransferItems)
    .where(eq(schema.stockTransferItems.transferId, id));
  const itemsWithoutSource = existingItems.filter((item) => !item.sourceLocationId);
  if (itemsWithoutSource.length > 0) {
    throw new Error(
      `Cannot edit this stock transfer: ${itemsWithoutSource.length} items missing source location data.`
    );
  }

  return { existingTransfer, voucher, isOptional, existingItems };
}
