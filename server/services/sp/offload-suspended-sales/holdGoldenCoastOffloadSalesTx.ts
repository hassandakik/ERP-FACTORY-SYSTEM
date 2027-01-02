/**
 * Holding the till sales of a Golden Coast container whose offload is being
 * reversed.
 *
 * A reversal takes the container's stock back out. The till sales that sold
 * those items since the offload would otherwise stay posted against stock that
 * is no longer there, at a cost the corrected offload is about to change. Each
 * of them is made optional first: its stock comes back at the exact value it
 * relieved and it stops counting, and the cash settlement it posted in Golden
 * Coast and in the parent company is retired with it. The next offload of the
 * container posts them again (restoreGoldenCoastOffloadSalesTx).
 *
 * A sale the books refuse to change (a closed period, a month whose profit
 * split is final) stays posted and is counted, so the reversal itself is never
 * blocked by it.
 */
import { and, eq, isNull } from "drizzle-orm";
import { spOffloadSuspendedSales } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import type { OffloadSalesActor } from "../../containers/offload-suspended-sales/offloadSaleRefusal";
import {
  postedSalesOfOffloadTx,
  type SaleCandidate,
  type SuspendedOffloadSales,
} from "../../containers/offload-suspended-sales/suspendOffloadSalesTx";
import { setVoucherOptionalTx } from "../../vouchers/sales-update/setVoucherOptionalTx";
import { isHeldSaleRefusal, retireSaleSettlementTx, saleMonthFinalizedTx } from "./goldenCoastSaleSettlement";

export interface HoldGoldenCoastOffloadSalesInput {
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

/** Makes one sale optional, retires its settlement and records that this container holds it. */
async function holdSaleStepTx(step: DbTransaction, input: HoldGoldenCoastOffloadSalesInput, sale: SaleCandidate) {
  const changed = await setVoucherOptionalTx(step, {
    voucherId: sale.id,
    companyId: input.companyId,
    optional: true,
    actor: input.actor,
    reason: `Offload of container ${input.containerNumber} reversed`,
    settlementsHandledByCaller: true,
  });
  if (!changed) return false;
  const settlementPayableUsd = await retireSaleSettlementTx(step, input.companyId, sale.clientSaleId);
  // A hold left open by an earlier reversal is stale once the sale is posted again.
  await step
    .update(spOffloadSuspendedSales)
    .set({ restoredAt: new Date(), restoredBy: input.actor.username ?? null })
    .where(and(eq(spOffloadSuspendedSales.voucherId, sale.id), isNull(spOffloadSuspendedSales.restoredAt)));
  await step.insert(spOffloadSuspendedSales).values({
    companyId: input.companyId,
    spContainerId: input.containerId,
    voucherId: sale.id,
    locationId: input.locationId,
    settlementPayableUsd,
    suspendedBy: input.actor.username ?? null,
  });
  return true;
}

/** Holds one sale; rolled back alone, and left posted, when the books refuse it. */
async function holdSaleTx(tx: DbTransaction, input: HoldGoldenCoastOffloadSalesInput, sale: SaleCandidate) {
  if (voucherMutationBlockReason(sale)) return false;
  if (await saleMonthFinalizedTx(tx, input.companyId, sale.saleDate)) return false;
  try {
    return await tx.transaction((step) => holdSaleStepTx(step, input, sale));
  } catch (error) {
    if (!isHeldSaleRefusal(error)) throw error;
    return false;
  }
}

/** Run before the reversal takes the stock out, on the reversal's own transaction. */
export async function holdGoldenCoastOffloadSalesTx(
  tx: DbTransaction,
  input: HoldGoldenCoastOffloadSalesInput
): Promise<SuspendedOffloadSales> {
  const sales = await postedSalesOfOffloadTx(tx, input);
  let suspended = 0;
  for (const sale of sales) {
    if (await holdSaleTx(tx, input, sale)) suspended += 1;
  }
  return { suspended, leftPosted: sales.length - suspended };
}
