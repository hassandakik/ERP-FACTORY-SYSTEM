// Extracted from ./retailPosCancellationRoutes.ts
import { and, eq } from "drizzle-orm";
import { retailPosSaleItems } from "@shared/schema";
import { type DbTransaction } from "../../db";

export async function loadCanceledSaleItems(tx: DbTransaction, companyId: number, saleId: number) {
  return tx
    .select({
      id: retailPosSaleItems.id,
      variantId: retailPosSaleItems.variantId,
      quantity: retailPosSaleItems.quantity,
      returnedQuantity: retailPosSaleItems.returnedQuantity,
      unitPrice: retailPosSaleItems.unitPrice,
      grossUnitPrice: retailPosSaleItems.grossUnitPrice,
      taxAmount: retailPosSaleItems.taxAmount,
      unitCost: retailPosSaleItems.unitCost,
    })
    .from(retailPosSaleItems)
    .where(and(eq(retailPosSaleItems.saleId, saleId), eq(retailPosSaleItems.companyId, companyId)));
}
