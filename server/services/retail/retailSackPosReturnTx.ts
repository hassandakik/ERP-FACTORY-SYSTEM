import { and, eq, sql } from "drizzle-orm";
import {
  retailStockMovements,
  retailStockOperations,
  retailPosSales,
  retailPosSaleItems,
  voucherEntries,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal, lineAmount } from "../../lib/money";
import {
  loadSackPosSourcesTx,
  findOriginalAllocation,
  bookedTrackedCostTx,
  persistSackPosRangesTx,
} from "./retailSackPosStockTx";
import { planSackPosReturn } from "./retail-sack-custody/retailSackPosAllocation.mjs";
import { projectSackReceipt } from "./retail-sack-custody/retailSackReceiptProjection.mjs";
import { setSackInventoryQuantity } from "./retailStockLedger";
import { lockVoucherTx, liveReversalOfTx } from "../accounting/voucherCorrectionHelpers";
import { ensureRetailAccountingSettingsTx } from "./retail-accounting-settings/retailAccountingSettingsService";

import { savedSackSaleAllocationSchema, type SackSaleAllocation } from "./retail-sack-custody/retailSackPosEvidence";

type ReturnInput = {
  companyId: number;
  saleId: number;
  saleItemId: number;
  variantId: number;
  locationId: number;
  sold: string;
  alreadyReturned: string;
  unitCost: string;
  quantity: number;
  restock: boolean;
  stock: { quantity: string; averageCost: string; exactValue?: string };
};
async function loadSaleAllocationTx(
  tx: DbTransaction,
  { companyId, saleId, saleItemId, variantId, locationId, sold, unitCost }: ReturnInput
) {
  const [movement] = await tx
    .select()
    .from(retailStockMovements)
    .where(
      and(
        eq(retailStockMovements.companyId, companyId),
        eq(retailStockMovements.eventKey, `sale:${saleId}:${saleItemId}`),
        eq(retailStockMovements.referenceType, "retail_pos_sale"),
        eq(retailStockMovements.referenceId, String(saleId)),
        eq(retailStockMovements.movementType, "sale"),
        eq(retailStockMovements.variantId, variantId),
        eq(retailStockMovements.locationId, locationId)
      )
    )
    .limit(1);
  const raw = movement?.metadata.sackAllocation;
  if (raw === undefined) {
    // Do not silently treat a missing tracked sale record as an old untracked sale.
    const [tracked] = await tx
      .select({ id: retailStockOperations.id })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.operationType, "pending_sack"),
          sql`(${retailStockOperations.metadata}->'batches') @> ${JSON.stringify([{ saleItemId, status: "sold" }])}::jsonb`
        )
      )
      .limit(1);
    if (tracked) throw Error("Original sack sale allocation is missing");
    return null;
  }
  const allocation = savedSackSaleAllocationSchema.parse(raw);
  if (
    !movement ||
    movement.metadata.saleItemId !== saleItemId ||
    !new MoneyDecimal(sold).eq(allocation.quantity) ||
    !new MoneyDecimal(movement.quantityDelta).eq(-allocation.quantity) ||
    allocation.ranges.some((r) => r.variantId !== variantId || r.locationId !== locationId) ||
    !new MoneyDecimal(allocation.exactCost).div(allocation.quantity).toDecimalPlaces(6).eq(unitCost) ||
    !new MoneyDecimal(allocation.legacyCost).toDecimalPlaces(2).eq(allocation.legacyBookedCost)
  )
    throw Error("Original sale allocation does not reconcile to its sale line");
  return allocation;
}
/** Stable cents for the untracked tail of a tracked sale line. */
function legacyBookedPortion(allocation: SackSaleAllocation, alreadyReturned: number, quantity: number) {
  const tracked = allocation.quantity - allocation.legacyQuantity;
  const from = Math.max(0, alreadyReturned - tracked),
    to = Math.max(0, alreadyReturned + quantity - tracked);
  if (to === from) return new MoneyDecimal(0);
  if (!allocation.legacyQuantity || to > allocation.legacyQuantity)
    throw Error("Original legacy return portion is invalid");
  const total = new MoneyDecimal(allocation.legacyBookedCost).times(100);
  return total
    .times(to)
    .div(allocation.legacyQuantity)
    .floor()
    .minus(total.times(from).div(allocation.legacyQuantity).floor())
    .div(100);
}

async function expectedSaleCostTx(tx: DbTransaction, companyId: number, saleId: number) {
  const lines = await tx
    .select()
    .from(retailPosSaleItems)
    .where(and(eq(retailPosSaleItems.companyId, companyId), eq(retailPosSaleItems.saleId, saleId)));
  const moves = await tx
    .select({ metadata: retailStockMovements.metadata })
    .from(retailStockMovements)
    .where(
      and(
        eq(retailStockMovements.companyId, companyId),
        eq(retailStockMovements.referenceType, "retail_pos_sale"),
        eq(retailStockMovements.referenceId, String(saleId)),
        eq(retailStockMovements.movementType, "sale")
      )
    );
  const byItem = new Map<number, SackSaleAllocation>();
  for (const move of moves) {
    if (move.metadata.sackAllocation === undefined) continue;
    const itemId = Number(move.metadata.saleItemId);
    if (byItem.has(itemId) || !lines.some((l) => l.id === itemId))
      throw Error("Duplicate or orphaned tracked sale evidence");
    byItem.set(itemId, savedSackSaleAllocationSchema.parse(move.metadata.sackAllocation));
  }
  const expected = lines
    .reduce(
      (sum, line) => sum.plus(byItem.get(line.id)?.bookedCost ?? lineAmount(line.quantity, line.unitCost)),
      new MoneyDecimal(0)
    )
    .toDecimalPlaces(2);
  return expected;
}
async function verifySaleCostEntriesTx(
  tx: DbTransaction,
  input: Pick<ReturnInput, "companyId" | "locationId" | "saleId">,
  voucherId: number,
  expected: InstanceType<typeof MoneyDecimal>
) {
  const { companyId, saleId, locationId } = input;
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)));
  const cost = entries.filter((e) => e.narration === `Retail sale #${saleId} · COGS`);
  const asset = entries.filter((e) => e.narration === `Retail sale #${saleId} · inventory`);
  const settings = await ensureRetailAccountingSettingsTx(tx, companyId, locationId);
  const debit = cost.reduce(
    (sum, e) => sum.plus(e.debitAmount ?? "0").minus(e.creditAmount ?? "0"),
    new MoneyDecimal(0)
  );
  const credit = asset.reduce(
    (sum, e) => sum.plus(e.creditAmount ?? "0").minus(e.debitAmount ?? "0"),
    new MoneyDecimal(0)
  );
  if (
    !debit.eq(expected) ||
    !credit.eq(expected) ||
    cost.some((e) => e.ledgerAccountId !== settings.cogsLedgerAccountId) ||
    asset.some((e) => e.ledgerAccountId !== settings.inventoryAssetLedgerAccountId) ||
    (expected.gt(0) && (cost.length !== 1 || asset.length !== 1))
  )
    throw Error("Original sale COGS and inventory journal do not reconcile to saved sack allocations");
}
function isLiveSaleVoucher(v: Awaited<ReturnType<typeof lockVoucherTx>>, saleId: number, locationId: number) {
  return (
    !v.deletedAt &&
    !v.optional &&
    !v.reversalOfVoucherId &&
    v.postedByEngine &&
    v.locationId === locationId &&
    v.voucherNumber === `RETAIL-SALE-${saleId}` &&
    v.sourceModule === "Retail"
  );
}
async function verifySaleVoucherTx(
  tx: DbTransaction,
  companyId: number,
  saleId: number,
  locationId: number,
  booked: InstanceType<typeof MoneyDecimal>
) {
  const [sale] = await tx
    .select({ voucherId: retailPosSales.accountingVoucherId })
    .from(retailPosSales)
    .where(and(eq(retailPosSales.companyId, companyId), eq(retailPosSales.id, saleId)))
    .limit(1);
  if (!sale?.voucherId) {
    if (booked.gt(0)) throw Error("Original tracked sale accounting voucher is missing");
    return;
  }
  const v = await lockVoucherTx(tx, sale.voucherId, companyId);
  if (!isLiveSaleVoucher(v, saleId, locationId) || (await liveReversalOfTx(tx, companyId, v.id)))
    throw Error("Original tracked sale accounting voucher is unavailable");
  const expected = await expectedSaleCostTx(tx, companyId, saleId);
  await verifySaleCostEntriesTx(tx, { companyId, saleId, locationId }, v.id, expected);
}
async function restoreReturnedPiecesTx(
  tx: DbTransaction,
  input: ReturnInput,
  plan: ReturnType<typeof planSackPosReturn>
) {
  const { restock, stock, quantity, companyId, variantId, locationId } = input;
  const projected = restock
    ? projectSackReceipt(stock.quantity, stock.averageCost, quantity, plan.exactCost, stock.exactValue)
    : null;
  if (projected) {
    const delta = new MoneyDecimal(projected.valueDelta),
      exact = new MoneyDecimal(plan.exactCost);
    if (delta.minus(exact).abs().gte("0.005"))
      throw Error("Restocked sack cost cannot reconcile to aggregate inventory precision");
    await setSackInventoryQuantity(
      tx,
      { companyId, variantId, locationId },
      projected.quantity,
      projected.averageCost,
      plan.exactCost
    );
  }
  return projected;
}
export async function returnSackPosStockTx(tx: DbTransaction, input: ReturnInput) {
  const { companyId, saleId, saleItemId, locationId, quantity, restock, stock } = input;
  const allocation = await loadSaleAllocationTx(tx, input);
  if (!allocation) return null; // old untracked sale retains existing refund semantics
  const alreadyReturned = Number(input.alreadyReturned);
  const sources = await loadSackPosSourcesTx(tx, companyId, {
    sackIds: [...new Set(allocation.ranges.map((r) => r.sackId))],
  });
  const plan = planSackPosReturn(allocation, alreadyReturned, quantity, (r) => findOriginalAllocation(sources, r));
  const originalBooked = (
    await bookedTrackedCostTx(tx, { companyId, locationId, verifyLocation: false }, sources, allocation.ranges)
  ).plus(allocation.legacyBookedCost);
  if (!originalBooked.eq(allocation.bookedCost)) throw Error("Original sale booked cost changed");
  await verifySaleVoucherTx(tx, companyId, saleId, locationId, originalBooked);
  const booked = (await bookedTrackedCostTx(tx, { companyId, locationId }, sources, plan.ranges)).plus(
    legacyBookedPortion(allocation, alreadyReturned, quantity)
  );
  const projected = await restoreReturnedPiecesTx(tx, input, plan);
  await persistSackPosRangesTx(tx, companyId, sources, plan.ranges, {
    saleItemId,
    disposition: restock ? "restock" : "discard",
  });
  return {
    after: projected?.quantity ?? stock.quantity,
    unitCost: plan.unitCost,
    costValue: restock ? booked : new MoneyDecimal(0),
    // The refund journal restores the original booked cents, not a newly
    // rounded weighted average. The generic tracker must not double-book it.
    projectionAdjustment: projected ? booked.minus(projected.valueDelta) : new MoneyDecimal(0),
    evidence: {
      format: 1,
      quantity,
      ...plan,
      bookedCost: booked.toFixed(2),
      disposition: restock ? "restock" : "discard",
    },
  };
}

/** A historical sale without sack provenance can be restored as untracked stock.
 * Preserve any current tracked pieces; do not create a fictitious sack. */
export async function restoreLegacyReturnAlongsideSacksTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    variantId: number;
    locationId: number;
    quantity: number;
    unitCost: string;
    stock: { quantity: string; averageCost: string; exactValue?: string };
  }
) {
  const sources = await loadSackPosSourcesTx(tx, input.companyId, {
    variantId: input.variantId,
    locationId: input.locationId,
  });
  if (!sources.length) return null;
  // Existing historical fractional quantities are permitted; tracked physical
  // pieces remain untouched. Never reset the average from a negative aggregate.
  const q = new MoneyDecimal(input.stock.quantity),
    average = new MoneyDecimal(input.stock.averageCost);
  if (q.lt(0) || average.lt(0)) throw Error("Resolve negative tracked aggregate inventory before return");
  const value = lineAmount(input.quantity, input.unitCost);
  const after = q.plus(input.quantity);
  const beforeValue = new MoneyDecimal(input.stock.exactValue ?? q.times(average));
  const next = beforeValue.plus(value).div(after).toDecimalPlaces(6);
  if (after.gte("100000000000000") || next.gte("100000000000000"))
    throw Error("Returned inventory exceeds storage precision");
  if (input.stock.exactValue === undefined && after.times(next).minus(beforeValue).minus(value).abs().gte("0.005"))
    throw Error("Untracked return cannot reconcile alongside sack stock");
  await setSackInventoryQuantity(
    tx,
    { companyId: input.companyId, variantId: input.variantId, locationId: input.locationId },
    after.toFixed(6),
    next.toFixed(6),
    value.toFixed(12)
  );
  return after.toFixed(6);
}
