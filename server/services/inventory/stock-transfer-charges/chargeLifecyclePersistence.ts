import { and, eq } from "drizzle-orm";
import { stockTransferVouchers } from "@shared/schema";
import { db } from "../../../db";
import { stockChargeState } from "../stockTransferChargeLifecycleState";
import type { LifecycleInput } from "./chargeLifecycleOrder";
import { changeStockTransferChargeLifecycleTx } from "./stockTransferChargeLifecycle";

export function changeStockTransferChargeLifecycle(input: LifecycleInput) {
  return db.transaction((tx) => changeStockTransferChargeLifecycleTx(tx, input));
}

/** The caller must first resolve the voucher within the active company. */
export async function readStockTransferChargeLifecycle(transferId: number, voucherId: number) {
  const [row] = await db
    .select({ lifecycle: stockTransferVouchers.chargeLifecycle })
    .from(stockTransferVouchers)
    .where(and(eq(stockTransferVouchers.id, transferId), eq(stockTransferVouchers.voucherId, voucherId)))
    .limit(1);
  return stockChargeState(row?.lifecycle);
}
