import { and, eq, inArray } from "drizzle-orm";
import { containerOffloadItems, poLineItems, purchaseOrders } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { positiveIds } from "../offload-lifecycle/types";
import type { OffloadSalesActor } from "./offloadSaleRefusal";
import { suspendOffloadSalesTx, type SuspendedOffloadSales } from "./suspendOffloadSalesTx";

export interface ReversedOffload {
  container: { id: number; companyId: number; containerNumber: string };
  offload: { id: number; locationId: number };
  /** The day the offload is booked at, read before the reversal clears it. */
  offloadDate: string | null;
  actor: OffloadSalesActor;
}

/** The items the offload received: its stored lines, or the purchase order lines of an offload that stored none. */
async function offloadStockItemIdsTx(tx: DbTransaction, reversed: ReversedOffload): Promise<number[]> {
  const stored = await tx
    .select({ stockItemId: containerOffloadItems.stockItemId })
    .from(containerOffloadItems)
    .where(eq(containerOffloadItems.offloadId, reversed.offload.id));
  if (stored.length > 0) return positiveIds(stored.map((item) => item.stockItemId));
  const ordered = await tx
    .select({ stockItemId: poLineItems.stockItemId })
    .from(poLineItems)
    .where(
      inArray(
        poLineItems.poId,
        tx
          .select({ id: purchaseOrders.id })
          .from(purchaseOrders)
          .where(
            and(
              eq(purchaseOrders.containerId, reversed.container.id),
              eq(purchaseOrders.companyId, reversed.container.companyId)
            )
          )
      )
    );
  return positiveIds(ordered.map((item) => item.stockItemId));
}

/**
 * Makes optional the POS sales that sold the items of an offload about to be
 * reversed. Call it on the reversal's transaction while the offload's lines
 * still exist and before its stock is taken out.
 */
export async function holdReversedOffloadSalesTx(
  tx: DbTransaction,
  reversed: ReversedOffload
): Promise<SuspendedOffloadSales> {
  return suspendOffloadSalesTx(tx, {
    companyId: reversed.container.companyId,
    containerId: reversed.container.id,
    containerNumber: reversed.container.containerNumber,
    locationId: reversed.offload.locationId,
    offloadDate: reversed.offloadDate,
    stockItemIds: await offloadStockItemIdsTx(tx, reversed),
    actor: reversed.actor,
  });
}
