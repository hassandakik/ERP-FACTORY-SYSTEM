/**
 * Posting again the till sales a reversed Golden Coast offload was holding.
 *
 * Once the container is offloaded again its stock is back, at the corrected
 * cost. Every sale held for a container of the company that is offloaded now
 * is posted again, oldest first: it issues its stock at the current cost, its
 * lines take the new cost and profit, and the cash settlement retired with it
 * is posted again in Golden Coast and in the parent company. A sale the books
 * refuse (stock too short at its location, a period closed or a month made
 * final since) stays optional and held, and the next offload tries again.
 */
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { spContainers, spOffloadSuspendedSales, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import type { PostingActor } from "../../accounting/centralPostingEngine";
import { offloadSalesActor, type OffloadSalesActor } from "../../containers/offload-suspended-sales/offloadSaleRefusal";
import {
  recostSaleLinesTx,
  type RestoredOffloadSales,
  type RestoreOffloadSalesInput,
} from "../../containers/offload-suspended-sales/restoreOffloadSalesTx";
import { postGoldenCoastPosAccountingTx } from "../../pos/goldenCoastPosAccounting";
import { setVoucherOptionalTx } from "../../vouchers/sales-update/setVoucherOptionalTx";
import {
  isHeldSaleRefusal,
  loadSaleSettlementTx,
  saleMonthFinalizedTx,
  type SaleSettlement,
} from "./goldenCoastSaleSettlement";

type HeldSale = {
  holdId: number;
  voucherId: number;
  voucherNumber: string;
  locationId: number | null;
  optional: boolean;
  deleted: boolean;
  saleDate: string;
  settlementPayableUsd: string | null;
  containerNumber: string;
};

/** Open holds whose container is offloaded again, oldest sale first. */
async function heldSalesTx(tx: DbTransaction, companyId: number): Promise<HeldSale[]> {
  const saleDate = sql<string>`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate})`;
  return tx
    .select({
      holdId: spOffloadSuspendedSales.id,
      voucherId: vouchers.id,
      voucherNumber: vouchers.voucherNumber,
      locationId: vouchers.locationId,
      optional: vouchers.optional,
      deleted: sql<boolean>`${vouchers.deletedAt} IS NOT NULL`,
      saleDate: sql<string>`${saleDate}::text`,
      settlementPayableUsd: spOffloadSuspendedSales.settlementPayableUsd,
      containerNumber: sql<string>`COALESCE(${spContainers.containerNumber}, '')`,
    })
    .from(spOffloadSuspendedSales)
    .innerJoin(vouchers, eq(vouchers.id, spOffloadSuspendedSales.voucherId))
    .innerJoin(spContainers, eq(spContainers.id, spOffloadSuspendedSales.spContainerId))
    .where(
      and(
        eq(spOffloadSuspendedSales.companyId, companyId),
        isNull(spOffloadSuspendedSales.restoredAt),
        eq(spContainers.status, "offloaded")
      )
    )
    .orderBy(asc(saleDate), asc(vouchers.id));
}

async function closeHoldTx(tx: DbTransaction, holdId: number, actor: OffloadSalesActor) {
  await tx
    .update(spOffloadSuspendedSales)
    .set({ restoredAt: new Date(), restoredBy: actor.username ?? null })
    .where(eq(spOffloadSuspendedSales.id, holdId));
}

/** Posts the sale, its new cost and its settlement again, and closes the hold. */
async function restoreSaleStepTx(
  step: DbTransaction,
  input: RestoreOffloadSalesInput,
  sale: HeldSale,
  settlement: SaleSettlement | null
) {
  const reason = `Container ${sale.containerNumber} offloaded again`;
  await setVoucherOptionalTx(step, {
    voucherId: sale.voucherId,
    companyId: input.companyId,
    optional: false,
    actor: input.actor,
    reason,
    settlementsHandledByCaller: true,
  });
  await recostSaleLinesTx(step, input.companyId, sale);
  if (settlement) {
    await postGoldenCoastPosAccountingTx({
      ...settlement,
      tx: step,
      // Each hold is restored once, so its id never repeats a revision the sale used.
      revision: `reoffload${sale.holdId}`,
      actor: { ...input.actor, reason: `${reason}: Golden Coast POS sale ${sale.voucherNumber} posted again` },
    });
  }
  await closeHoldTx(step, sale.holdId, input.actor);
}

/** Restores one held sale; rolled back alone, and left held, when the books refuse it. */
async function restoreSaleTx(tx: DbTransaction, input: RestoreOffloadSalesInput, sale: HeldSale) {
  if (await saleMonthFinalizedTx(tx, input.companyId, sale.saleDate)) return false;
  const payableUsd = sale.settlementPayableUsd;
  const settlement =
    payableUsd == null
      ? null
      : await loadSaleSettlementTx(tx, { companyId: input.companyId, voucherId: sale.voucherId, payableUsd });
  // A settlement was retired with the sale but can no longer be posted: the sale waits.
  if (payableUsd != null && !settlement) return false;
  try {
    await tx.transaction((step) => restoreSaleStepTx(step, input, sale, settlement));
    return true;
  } catch (error) {
    if (!isHeldSaleRefusal(error)) throw error;
    return false;
  }
}

/** Run after the offload received its stock, on the offload's own transaction. */
export async function restoreGoldenCoastOffloadSalesTx(
  tx: DbTransaction,
  input: RestoreOffloadSalesInput
): Promise<RestoredOffloadSales> {
  let restored = 0;
  let stillOptional = 0;
  for (const sale of await heldSalesTx(tx, input.companyId)) {
    // Deleted, or posted again since: nothing is left to restore.
    if (sale.deleted || !sale.optional) await closeHoldTx(tx, sale.holdId, input.actor);
    else if (await restoreSaleTx(tx, input, sale)) restored += 1;
    else stillOptional += 1;
  }
  return { restored, stillOptional };
}

/** Marks the container offloaded, then posts again the sales its reversed offload was holding. */
export async function completeGoldenCoastOffloadTx(
  tx: DbTransaction,
  offload: { companyId: number; containerId: number; actor: PostingActor }
): Promise<RestoredOffloadSales> {
  await tx
    .update(spContainers)
    .set({ status: "offloaded" })
    .where(and(eq(spContainers.id, offload.containerId), eq(spContainers.companyId, offload.companyId)));
  return restoreGoldenCoastOffloadSalesTx(tx, {
    companyId: offload.companyId,
    actor: offloadSalesActor(offload.actor),
  });
}
