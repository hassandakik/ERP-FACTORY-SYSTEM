/**
 * Posting again the POS sales a reversed offload was holding.
 *
 * Once the container is offloaded again its stock is back, at the corrected
 * cost. Every sale held for a container of the company that is offloaded now
 * is posted again, oldest first: it issues its stock at the current cost, its
 * cost of goods journal is posted from that value and its lines take the new
 * cost and profit. A sale the books refuse (stock too short at its location, a
 * month closed since) stays optional and held, and the next offload tries again.
 */
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { containerOffloadSuspendedSales, containers, salesItems, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import {
  divideInventoryValues,
  inventoryMoney,
  inventoryUnitCost,
  subtractInventoryValues,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import { setVoucherOptionalTx } from "../../vouchers/sales-update/setVoucherOptionalTx";
import { isSaleChangeRefusal, type OffloadSalesActor } from "./offloadSaleRefusal";
import { restateSaleCostEvidenceTx } from "./restateSaleCostEvidenceTx";

export interface RestoreOffloadSalesInput {
  companyId: number;
  actor: OffloadSalesActor;
}

export interface RestoredOffloadSales {
  /** Sales posted again at the new cost. */
  restored: number;
  /** Sales still optional because the books refused to post them again. */
  stillOptional: number;
}

type HeldSale = {
  holdId: number;
  voucherId: number;
  locationId: number | null;
  optional: boolean;
  deleted: boolean;
  containerNumber: string;
};

/** Open holds whose container is offloaded again, oldest sale first. */
async function heldSalesTx(tx: DbTransaction, companyId: number): Promise<HeldSale[]> {
  const saleDate = sql<string>`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate})`;
  return tx
    .select({
      holdId: containerOffloadSuspendedSales.id,
      voucherId: vouchers.id,
      locationId: vouchers.locationId,
      optional: vouchers.optional,
      deleted: sql<boolean>`${vouchers.deletedAt} IS NOT NULL`,
      containerNumber: containers.containerNumber,
    })
    .from(containerOffloadSuspendedSales)
    .innerJoin(vouchers, eq(vouchers.id, containerOffloadSuspendedSales.voucherId))
    .innerJoin(containers, eq(containers.id, containerOffloadSuspendedSales.containerId))
    .where(
      and(
        eq(containerOffloadSuspendedSales.companyId, companyId),
        isNull(containerOffloadSuspendedSales.restoredAt),
        eq(containers.status, "OFFLOADED")
      )
    )
    .orderBy(asc(saleDate), asc(vouchers.id));
}

/**
 * The sale's lines take the cost its stock was issued at this time, and the
 * profit that leaves; its stock history then follows the new cost.
 */
export async function recostSaleLinesTx(
  tx: DbTransaction,
  companyId: number,
  sale: Pick<HeldSale, "voucherId" | "locationId">
) {
  const lines = await tx.select().from(salesItems).where(eq(salesItems.voucherId, sale.voucherId));
  for (const line of lines) {
    if (line.valueMoved == null) continue;
    const cost = toInventoryDecimal(line.valueMoved);
    await tx
      .update(salesItems)
      .set({
        costPrice: inventoryUnitCost(divideInventoryValues(cost, toInventoryDecimal(line.quantity).abs())),
        totalCost: inventoryMoney(cost),
        profit: inventoryMoney(subtractInventoryValues(line.totalSales, cost)),
      })
      .where(eq(salesItems.id, line.id));
  }
  if (sale.locationId == null) return;
  await restateSaleCostEvidenceTx(tx, { companyId, voucherId: sale.voucherId, locationId: sale.locationId });
}

async function closeHoldTx(tx: DbTransaction, holdId: number, actor: OffloadSalesActor) {
  await tx
    .update(containerOffloadSuspendedSales)
    .set({ restoredAt: new Date(), restoredBy: actor.username ?? null })
    .where(eq(containerOffloadSuspendedSales.id, holdId));
}

/** Posts one held sale again; rolled back alone, and left held, when the books refuse it. */
async function restoreSaleTx(tx: DbTransaction, input: RestoreOffloadSalesInput, sale: HeldSale) {
  try {
    await tx.transaction(async (step) => {
      await setVoucherOptionalTx(step, {
        voucherId: sale.voucherId,
        companyId: input.companyId,
        optional: false,
        actor: input.actor,
        reason: `Container ${sale.containerNumber} offloaded again`,
      });
      await recostSaleLinesTx(step, input.companyId, sale);
      await closeHoldTx(step, sale.holdId, input.actor);
    });
    return true;
  } catch (error) {
    if (!isSaleChangeRefusal(error)) throw error;
    return false;
  }
}

/** Run after the offload received its stock, on the offload's own transaction. */
export async function restoreOffloadSalesTx(
  tx: DbTransaction,
  input: RestoreOffloadSalesInput
): Promise<RestoredOffloadSales> {
  let restored = 0;
  let stillOptional = 0;
  for (const sale of await heldSalesTx(tx, input.companyId)) {
    // Deleted, or posted again by hand since: nothing is left to restore.
    if (sale.deleted || !sale.optional) await closeHoldTx(tx, sale.holdId, input.actor);
    else if (await restoreSaleTx(tx, input, sale)) restored += 1;
    else stillOptional += 1;
  }
  return { restored, stillOptional };
}
