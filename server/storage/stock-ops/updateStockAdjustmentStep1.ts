// Extracted from ./updateStockAdjustment.ts
import { eq } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import * as schema from "@shared/schema";

export async function updateStockAdjustmentStep1(
  tx: DbTransaction,
  existingAdjustment: {
    id: number;
    voucherId: number;
    locationId: number;
    adjustmentType: string;
    notes: string | null;
    createdAt: Date;
  }
) {
  const [voucher] = await tx
    .select()
    .from(schema.vouchers)
    .where(eq(schema.vouchers.id, existingAdjustment.voucherId))
    .for("update");
  return { voucher };
}
