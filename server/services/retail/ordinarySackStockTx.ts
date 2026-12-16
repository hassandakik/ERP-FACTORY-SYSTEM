import { and, eq } from "drizzle-orm";
import { retailStockOperations, retailStockMovements } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { loadSackPosSourcesTx, bookedTrackedCostTx, findOriginalAllocation } from "./retailSackPosStockTx";
import { planSackStockRemoval, type AvailableRange } from "./retail-sack-custody/retailSackPosAllocation.mjs";
import { verifySackCustodyTx, activeSackInventoryAccountTx } from "./retail-sack-custody/retailSackCustody";
import { assertPriorSackOffloadsTx } from "./retail-sack-custody/assertPriorSackOffloadsTx";
import { assertSubmittedSackAssetTx } from "./retail-sack-custody/assertSubmittedSackAssetTx";
import { exactSackRangeValue } from "./retail-sack-custody/retailSackBatchModel";
import { lockInventoryRowExact, setSackInventoryQuantity } from "./retailStockLedger";
import { projectStockReceipt } from "./retail-sack-custody/retailSackReceiptProjection.mjs";
import { retailSystemAccountIdTx } from "./retail-sack-custody/retailLedgerPosting";
import { RETAIL_INVENTORY_ADJUSTMENT_ACCOUNT } from "./retailInventoryJournal";
import { ensureRetailAccountingSettingsTx } from "./retail-accounting-settings/retailAccountingSettingsService";
import {
  type Basis,
  type Request,
  type Sources,
  type Plan,
  type Accounts,
  recordTrackedMovementTx,
} from "./recordTrackedMovementTx";
const money = (s: string | number) => new MoneyDecimal(s);
const delta = (b: { quantity: string; averageCost: string }, a: { quantity: string; averageCost: string }) =>
  money(a.quantity).times(a.averageCost).minus(money(b.quantity).times(b.averageCost));
type Stock = Awaited<ReturnType<typeof lockInventoryRowExact>>;
async function hasCustodyToReverseTx(tx: DbTransaction, p: Request) {
  if (p.kind !== "transfer" || !p.reverse) return false;
  const { companyId } = p;
  const [old] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "sack_custody"),
        eq(retailStockOperations.referenceId, String(p.documentId))
      )
    )
    .limit(1);
  return !!old;
}

async function verifyStockSourcesTx(tx: DbTransaction, companyId: number, sources: Sources) {
  for (const source of [...new Map(sources.map((s) => [s.id, s])).values()]) {
    await assertSubmittedSackAssetTx(tx, companyId, source.id, source.metadata, source.sack.receivingAccountId);
    await assertPriorSackOffloadsTx(tx, companyId, source.id, source.sack);
    await verifySackCustodyTx(tx, companyId, source.sack);
  }
}

async function applyStockGainTx(tx: DbTransaction, p: Extract<Request, { kind: "adjust" }>, stock: Stock, q: number) {
  const { companyId, variantId, locationId } = p;
  if (q === 0)
    return {
      after: stock.quantity,
      average: stock.averageCost,
      allocation: null,
    };
  // An over-count or new receipt is a legacy lot; do not invent historic
  // sack provenance for stock which never arrived in the original sack.
  const extra = money(q).negated(),
    value = extra.times(p.gainCost ?? stock.averageCost);
  const after = money(stock.quantity).plus(extra);
  if (!after.gt(0) || money(stock.quantity).lt(0) || value.lt(0))
    throw Error("Invalid aggregate gain alongside tracked stock");
  const average = money(stock.exactValue).plus(value).div(after).toDecimalPlaces(6);
  const newRow = {
    quantity: after.toFixed(6),
    averageCost: average.toFixed(6),
  };
  await setSackInventoryQuantity(
    tx,
    { companyId, variantId, locationId },
    newRow.quantity,
    newRow.averageCost,
    value.toFixed(12)
  );
  p.tracker?.adjustSackReturnDelta?.({ variantId, locationId }, value.minus(delta(stock, newRow)));
  return {
    after: newRow.quantity,
    average: newRow.averageCost,
    allocation: { untrackedGain: extra.toFixed(6) },
  };
}

// Corrections of a transfer must return the original transfer's pieces. Do
// not borrow other receipts merely because the barcode or the amount agrees.
async function originalTransferLimitsTx(tx: DbTransaction, p: Request) {
  const { companyId, variantId, locationId } = p;
  let eligible: Set<number> | null = null,
    legacyLimit: number | null = null;
  if (p.kind === "transfer" && p.reverse) {
    const ops = await tx
      .select({
        id: retailStockOperations.id,
        metadata: retailStockOperations.metadata,
      })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.operationType, "sack_custody"),
          eq(retailStockOperations.referenceId, String(p.documentId))
        )
      );
    eligible = new Set(ops.filter((op) => op.metadata.toLocationId === locationId).map((op) => op.id));
    const history = await tx
      .select()
      .from(retailStockMovements)
      .where(
        and(
          eq(retailStockMovements.companyId, companyId),
          eq(retailStockMovements.referenceType, "retail_transfer"),
          eq(retailStockMovements.referenceId, String(p.documentId)),
          eq(retailStockMovements.variantId, variantId),
          eq(retailStockMovements.locationId, locationId)
        )
      );
    legacyLimit = history.reduce((n, m) => {
      const a = m.metadata.sackStock as { legacyQuantity?: number } | undefined;
      return n + (m.movementType === "transfer_in" ? 1 : -1) * (a?.legacyQuantity ?? Math.abs(Number(m.quantityDelta)));
    }, 0);
  }
  return { eligible, legacyLimit };
}

function stockRanges(sources: Sources, p: Request, eligible: Set<number> | null): AvailableRange[] {
  const { variantId, locationId } = p;
  return sources.flatMap((s) =>
    s.sack.batches
      .filter(
        (r) =>
          r.variantId === variantId &&
          r.locationId === locationId &&
          (r.status === "receiving" || r.status === "available")
      )
      .map((r) => ({
        ...r,
        status:
          r.status === "available" && (!eligible || (r.transferOperationId && eligible.has(r.transferOperationId)))
            ? "available"
            : "receiving",
        sackReference: s.sack.sackReference,
        allocation: findOriginalAllocation(sources, r),
      }))
  );
}

async function stockAccountsTx(tx: DbTransaction, p: Request, plan: Plan) {
  const { companyId, locationId } = p;
  const from = (await ensureRetailAccountingSettingsTx(tx, companyId, locationId)).inventoryAssetLedgerAccountId;
  const target =
    p.kind === "transfer" && p.deferred
      ? await retailSystemAccountIdTx(tx, companyId, "RETAIL-IN-TRANSIT")
      : p.kind === "transfer"
        ? (await ensureRetailAccountingSettingsTx(tx, companyId, p.destination)).inventoryAssetLedgerAccountId
        : await retailSystemAccountIdTx(tx, companyId, RETAIL_INVENTORY_ADJUSTMENT_ACCOUNT);
  if (plan.ranges.length) {
    await activeSackInventoryAccountTx(tx, companyId, locationId, from);
    if (p.kind === "transfer" && !p.deferred) await activeSackInventoryAccountTx(tx, companyId, p.destination, target);
  }
  return { from, target };
}

async function moveTrackedRangesTx(tx: DbTransaction, p: Request, sources: Sources, plan: Plan, accounts: Accounts) {
  const { companyId, locationId } = p;
  const eventIds: number[] = [];
  let trackedBooked = money(0);
  for (const s of sources) {
    const chosen = plan.ranges.filter((r) => r.sackId === s.id);
    if (!chosen.length) continue;
    const booked = await bookedTrackedCostTx(tx, { companyId, locationId }, [s], chosen);
    trackedBooked = trackedBooked.plus(booked);
    eventIds.push(await recordTrackedMovementTx(tx, p, { ...accounts, s, booked, chosen }));
  }
  return { eventIds, trackedBooked };
}

async function updateAggregateStockTx(tx: DbTransaction, p: Request, stock: Stock, plan: Plan, q: number) {
  const { companyId, variantId, locationId } = p;
  const rest = { quantity: plan.quantity, averageCost: plan.averageCost };
  await setSackInventoryQuantity(
    tx,
    { companyId, variantId, locationId },
    rest.quantity,
    rest.averageCost,
    money(plan.exactCost).negated().toFixed(6)
  );
  // Subtract actual tracked contribution from ordinary before/after tracker.
  const legacy = money(plan.legacyCost);
  p.tracker?.adjustSackReturnDelta?.({ variantId, locationId }, legacy.negated().minus(delta(stock, rest)));
  let receiverAfter: string | undefined;
  if (p.kind === "transfer" && !p.deferred) {
    const dest = await lockInventoryRowExact(tx, companyId, variantId, p.destination);
    const next = projectStockReceipt(dest.quantity, dest.averageCost, q, plan.exactCost, dest.exactValue);
    if (money(next.valueDelta).minus(plan.exactCost).abs().gte("0.005"))
      throw Error("Transfer cost exceeds aggregate precision");
    await setSackInventoryQuantity(
      tx,
      { companyId, variantId, locationId: p.destination },
      next.quantity,
      next.averageCost,
      plan.exactCost
    );
    p.tracker?.adjustSackReturnDelta?.({ variantId, locationId: p.destination }, legacy.minus(delta(dest, next)));
    receiverAfter = next.quantity;
  }
  return receiverAfter;
}

/** Caller takes the sack namespace before its inventory locks and includes
 * every affected stock key in its ordinary journal tracker. Tracked booked
 * cents always post, including before a legacy inventory opening. The tracker
 * sees just the untracked residual; it must never book tracked stock twice. */
export async function writeOrdinarySackStockTx(tx: DbTransaction, p: Request) {
  const { companyId, variantId, locationId } = p;
  const stock = await lockInventoryRowExact(tx, companyId, variantId, locationId);
  const sources = await loadSackPosSourcesTx(tx, companyId, {
    variantId,
    locationId,
  });
  const destinations =
    p.kind === "transfer"
      ? await loadSackPosSourcesTx(tx, companyId, {
          variantId,
          locationId: p.destination,
        })
      : [];
  if (!sources.length && !destinations.length && !(await hasCustodyToReverseTx(tx, p))) return null;
  const q = p.kind === "transfer" ? p.quantity : money(stock.quantity).minus(p.target).toNumber();
  await verifyStockSourcesTx(tx, companyId, [...sources, ...destinations]);
  if (p.kind === "adjust" && q <= 0) return applyStockGainTx(tx, p, stock, q);
  const { eligible, legacyLimit } = await originalTransferLimitsTx(tx, p);
  const ranges = stockRanges(sources, p, eligible);
  const plan = planSackStockRemoval(stock, ranges, variantId, locationId, q);
  if (legacyLimit !== null && plan.legacyQuantity > legacyLimit)
    throw Error("Original transferred pieces are no longer available; first return them to this location");
  const accounts = await stockAccountsTx(tx, p, plan);
  const { eventIds, trackedBooked } = await moveTrackedRangesTx(tx, p, sources, plan, accounts);
  const receiverAfter = await updateAggregateStockTx(tx, p, stock, plan, q);
  return {
    after: plan.quantity,
    average: plan.averageCost,
    receiverAfter,
    allocation: {
      ranges: plan.ranges,
      legacyQuantity: plan.legacyQuantity,
      legacyCost: plan.legacyCost,
      legacyBookedCost: money(plan.legacyCost).toFixed(2),
      trackedBookedCost: trackedBooked.toFixed(2),
      exactCost: plan.exactCost,
      eventIds,
    },
  };
}

/** A replacement inventory import sets the ordinary residual's unit cost.
 * All receipt-owned pieces retain their immutable allocated values. */
export async function repriceImportedResidualTx(tx: DbTransaction, p: Basis, unitCost: string) {
  const stock = await lockInventoryRowExact(tx, p.companyId, p.variantId, p.locationId);
  const sources = await loadSackPosSourcesTx(tx, p.companyId, {
    variantId: p.variantId,
    locationId: p.locationId,
  });
  let trackedValue = money(0),
    trackedQuantity = money(0);
  for (const s of sources)
    for (const r of s.sack.batches) {
      if (
        r.variantId !== p.variantId ||
        r.locationId !== p.locationId ||
        !["receiving", "available"].includes(r.status)
      )
        continue;
      trackedValue = trackedValue.plus(exactSackRangeValue(s.sack, r));
      trackedQuantity = trackedQuantity.plus(r.quantity);
    }
  const total = money(stock.quantity),
    untracked = total.minus(trackedQuantity);
  if (untracked.lt(0)) throw Error("Import quantity is below the receipt-owned stock");
  const value = trackedValue.plus(untracked.times(unitCost)),
    change = value.minus(stock.exactValue);
  if (change.isZero()) return;
  const next = {
    quantity: stock.quantity,
    averageCost: total.isZero() ? "0.000000" : value.div(total).toFixed(6),
  };
  await setSackInventoryQuantity(
    tx,
    { companyId: p.companyId, variantId: p.variantId, locationId: p.locationId },
    next.quantity,
    next.averageCost,
    change.toFixed(12)
  );
  p.tracker?.adjustSackReturnDelta?.(
    { variantId: p.variantId, locationId: p.locationId },
    change.minus(delta(stock, next))
  );
}
