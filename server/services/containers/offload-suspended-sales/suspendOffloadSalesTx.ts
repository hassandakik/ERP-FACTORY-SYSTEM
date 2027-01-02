/**
 * Holding the POS sales of a container whose offload is being reversed.
 *
 * A reversal takes the container's stock back out. The sales that sold those
 * items since the offload would otherwise stay posted against stock that is no
 * longer there, at a cost the corrected offload is about to change. Each of
 * them is made optional first: its stock comes back at the exact value it
 * relieved, its cost of goods is removed and it stops counting. The next
 * offload of the container posts them again (restoreOffloadSalesTx).
 *
 * A sale the books refuse to change (a closed month, a sale with linked
 * supplier-partner or intercompany settlements) stays posted and is counted, so
 * the reversal itself is never blocked by it.
 */
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { containerOffloadSuspendedSales, salesItems, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { setVoucherOptionalTx } from "../../vouchers/sales-update/setVoucherOptionalTx";
import { isSaleChangeRefusal, type OffloadSalesActor } from "./offloadSaleRefusal";

export interface SuspendOffloadSalesInput {
  companyId: number;
  containerId: number;
  containerNumber: string;
  /** Where the offload put the stock; only sales from this location sold it. */
  locationId: number;
  /** The day the stock arrived (YYYY-MM-DD); earlier sales sold other stock. */
  offloadDate: string | null;
  stockItemIds: number[];
  actor: OffloadSalesActor;
}

export interface SuspendedOffloadSales {
  /** Sales made optional by this reversal. */
  suspended: number;
  /** Sales of the same items that the books refused to change. */
  leftPosted: number;
}

/** The stock an offload received: where, from which day, and which items. */
export type OffloadStock = Pick<SuspendOffloadSalesInput, "companyId" | "locationId" | "offloadDate" | "stockItemIds">;

export type SaleCandidate = {
  id: number;
  sourceModule: string | null;
  voucherNumber: string;
  clientSaleId: string | null;
  /** The day the sale counts in (YYYY-MM-DD). */
  saleDate: string;
};

/** Posted sales from the offload's location, on or after its date, with a line for one of its items; newest first. */
export async function postedSalesOfOffloadTx(tx: DbTransaction, input: OffloadStock): Promise<SaleCandidate[]> {
  if (input.stockItemIds.length === 0) return [];
  const saleDate = sql<string>`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate})`;
  return tx
    .select({
      id: vouchers.id,
      sourceModule: vouchers.sourceModule,
      voucherNumber: vouchers.voucherNumber,
      clientSaleId: vouchers.clientSaleId,
      saleDate: sql<string>`${saleDate}::text`,
    })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, input.companyId),
        eq(vouchers.voucherType, "Sales"),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        eq(vouchers.locationId, input.locationId),
        input.offloadDate ? gte(saleDate, input.offloadDate) : undefined,
        inArray(
          vouchers.id,
          tx
            .select({ voucherId: salesItems.voucherId })
            .from(salesItems)
            .where(inArray(salesItems.stockItemId, input.stockItemIds))
        )
      )
    )
    .orderBy(desc(saleDate), desc(vouchers.id));
}

/** Makes one sale optional and records that this container holds it; rolled back alone when refused. */
async function suspendSaleTx(tx: DbTransaction, input: SuspendOffloadSalesInput, sale: SaleCandidate) {
  if (voucherMutationBlockReason(sale)) return false;
  try {
    return await tx.transaction(async (step) => {
      const changed = await setVoucherOptionalTx(step, {
        voucherId: sale.id,
        companyId: input.companyId,
        optional: true,
        actor: input.actor,
        reason: `Offload of container ${input.containerNumber} reversed`,
      });
      if (!changed) return false;
      // A hold left open by an earlier reversal is stale once the sale is posted again.
      await step
        .update(containerOffloadSuspendedSales)
        .set({ restoredAt: new Date(), restoredBy: input.actor.username ?? null })
        .where(
          and(eq(containerOffloadSuspendedSales.voucherId, sale.id), isNull(containerOffloadSuspendedSales.restoredAt))
        );
      await step.insert(containerOffloadSuspendedSales).values({
        companyId: input.companyId,
        containerId: input.containerId,
        voucherId: sale.id,
        locationId: input.locationId,
        suspendedBy: input.actor.username ?? null,
      });
      return true;
    });
  } catch (error) {
    if (!isSaleChangeRefusal(error)) throw error;
    return false;
  }
}

/** Run before the reversal takes the stock out, on the reversal's own transaction. */
export async function suspendOffloadSalesTx(
  tx: DbTransaction,
  input: SuspendOffloadSalesInput
): Promise<SuspendedOffloadSales> {
  const sales = await postedSalesOfOffloadTx(tx, input);
  let suspended = 0;
  for (const sale of sales) {
    if (await suspendSaleTx(tx, input, sale)) suspended += 1;
  }
  return { suspended, leftPosted: sales.length - suspended };
}
