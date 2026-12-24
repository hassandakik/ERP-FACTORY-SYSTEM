/**
 * Suspending and restoring a container offload.
 *
 * `POST /api/offloads/:id/toggle-optional` flips an offload between active and
 * optional. Both directions are real financial and stock effects: suspending
 * removes the offloaded quantity from inventory at the exact value it was added
 * with and marks the offload's charge vouchers optional; restoring adds the
 * quantity back and reactivates them.
 *
 * The route used to decide the target state, generate a random operation id, and
 * run the whole effect set from a pre-transaction read. Two simultaneous
 * requests — a double-click, a proxy retry, an offline replay — both read
 * `optional = false`, both removed the stock, and both journaled a movement,
 * because the random operation id made every attempt look like a brand-new
 * movement to the canonical journal. The offload ended up suspended once on the
 * record and twice in inventory.
 *
 * The effect set is therefore transaction-owned, owned by one writer at a time,
 * and state-guarded:
 *
 * 1. A transaction-scoped advisory lock makes the toggle single-writer. An
 *    overlapping request is rejected with 409 OFFLOAD_TOGGLE_IN_PROGRESS rather
 *    than admitted to read the state the first request just wrote and undo it —
 *    a toggle has no target state of its own, so admitting the second request is
 *    what turns one user action into two opposite stock movements.
 * 2. The target state is derived from the state the caller saw, so the request
 *    means "make this offload optional/active", not "flip whatever is current".
 * 3. The container row is locked first and the offload row second — the same
 *    order every other offload writer uses — so all offload work for one
 *    container is serialized instead of interleaved.
 * 4. The locked offload state is re-read. If it already matches the target, the
 *    request is a replay of work that committed: it reports the current state
 *    and produces no stock, voucher, or container-status effect at all.
 *
 * A caller may additionally supply a stable request identity
 * (`X-Idempotency-Key` or `clientRequestId`), which the route wraps in the
 * durable financial-operation boundary so an identical retransmission replays
 * the recorded response and the canonical stock journal sees one movement key.
 */
import { utcToday } from "../../lib/dateUtils";
import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull, like, or } from "drizzle-orm";

import { containerOffloads, containers, vouchers } from "@shared/schema";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { openInventoryBatchTx } from "../inventory/stock-batch/openInventoryBatch";
import { openStockMovementBatchTx } from "../inventory/stock-batch/stockMovementBatch";
import type { StockMovementRequest } from "../inventory/stockMovementIntegrityService";
import {
  postPreCutoverOffloadMovementTx,
  syncContainerStockInTx,
} from "../accounting/perpetualInventory/stockReceipts";
import { editPostedFactoryVoucherTx } from "../factory/factoryVoucherCorrection";
import { recordRestoredLinesTx, type RestoredOffloadLine } from "./restoredOffloadLines";
import {
  lockOffloadOptionalToggleTarget,
  suspendMessage,
  restoreMessage,
  type OffloadOptionalToggleInput,
  type OffloadOptionalToggleTransaction,
  type OffloadOptionalToggleOutcome,
} from "./lockOffloadOptionalToggleTarget";
export {
  OffloadOptionalToggleError,
  type OffloadOptionalToggleInput,
  type OffloadOptionalToggleTransaction,
  type OffloadOptionalToggleOutcome,
} from "./lockOffloadOptionalToggleTarget";

const OFFLOAD_VOUCHER_PREFIXES = ["DUTY", "OFFICE", "TRANS", "XFER", "CHG"] as const;

/**
 * Applies the toggle inside the caller's transaction and returns the resulting
 * state. Every read that decides an effect happens after the rows are locked.
 */
export async function applyOffloadOptionalToggleTx(
  tx: OffloadOptionalToggleTransaction,
  input: OffloadOptionalToggleInput
): Promise<OffloadOptionalToggleOutcome> {
  const offloadOptionalToggleTarget = await lockOffloadOptionalToggleTarget(input, tx);
  if (offloadOptionalToggleTarget.done) return offloadOptionalToggleTarget.value;
  const { companyId, offloadId, targetOptional, lockedContainer, lockedOffload, offloadItems } =
    offloadOptionalToggleTarget;
  // A caller-supplied identity makes the canonical movement key stable across a
  // retransmission; without one the state guard above is what makes a repeat
  // safe, and each genuine transition still journals separately.
  const resolveOperationId = () => input.requestId?.trim() || randomUUID();
  const operationId = resolveOperationId();
  const occurredAt = new Date().toISOString();
  // The date the offload is booked at (wave 15, C1): the container's offload
  // date while it is active, the offload's own date while it is suspended.
  const offloadOwnDate =
    lockedOffload.offloadedAt instanceof Date ? lockedOffload.offloadedAt.toISOString().slice(0, 10) : null;
  const bookedOffloadDate = resolveBookedOffloadDate(targetOptional, lockedContainer, offloadOwnDate);
  let subLedgerDelta: Decimal = new MoneyDecimal(0);

  const { locationId } = lockedOffload;
  const stockItemIds = offloadItems.map((item) => item.stockItemId);
  const inventoryRows = await openInventoryBatchTx(tx, {
    companyId,
    keys: stockItemIds.map((stockItemId) => ({ locationId, stockItemId })),
    // Suspending a line whose stock row is gone moves nothing; restoring it opens the row again.
    createMissing: !targetOptional,
  });
  const journal = await openStockMovementBatchTx(tx, { companyId, stockItemIds, locationIds: [locationId] });
  const restoredLines: RestoredOffloadLine[] = [];

  for (const item of offloadItems) {
    const qty = toMoney(item.quantity);
    const lineValue = toMoney(item.totalValue);
    // What the sub-ledger holds of this line: value_moved (the line value on a
    // legacy line written before wave 11).
    const resolveMovedTotal = () => item.valueMoved ?? item.totalValue;
    const moved = toMoney(resolveMovedTotal());
    if (targetOptional) {
      // Suspending: remove exactly the value the offload put into the
      // sub-ledger; the stock-in journal (which only counts active offloads)
      // takes the same value out of Inventory.
      const reversed = inventoryRows.reverseExact({
        locationId,
        stockItemId: item.stockItemId,
        quantity: qty.toNumber(),
        value: moved.toFixed(2),
        sourceVoucherType: `offload-optional-suspend:${offloadId}`,
      });
      if (reversed) subLedgerDelta = subLedgerDelta.plus(toMoney(reversed.valueDelta));
    } else {
      // Restoring: receive the line again at its stored value (not its 2dp
      // rate). Into negative stock the receipt settles the shortage first, so
      // what the sub-ledger takes and the COGS variance are recorded again
      // for the stock-in journal.
      const received = inventoryRows.receiveAtValue({
        locationId,
        stockItemId: item.stockItemId,
        quantity: qty,
        value: lineValue,
        // Not a voucher id: the layer's source_voucher_id references vouchers.
        sourceVoucherType: `offload-optional-restore:${offloadId}`,
      });
      const valueMoved = toMoney(received.valueDelta);
      subLedgerDelta = subLedgerDelta.plus(valueMoved);
      restoredLines.push({
        id: item.id,
        value_moved: valueMoved.toFixed(2),
        cogs_variance: lineValue.minus(valueMoved).toFixed(2),
      });
    }
    const resolveUnitCost = () =>
      qty.isZero() ? toMoney(item.rate) : (targetOptional ? moved : lineValue).dividedBy(qty);
    const unitCost = resolveUnitCost();
    const buildStockMovement = (): StockMovementRequest => ({
      companyId,
      stockItemId: item.stockItemId,
      kind: "adjustment",
      quantity: qty.abs().toString(),
      unitCost: Decimal.max(unitCost, 0).toDecimalPlaces(6).toString(),
      fromLocationId: targetOptional ? lockedOffload.locationId : undefined,
      toLocationId: targetOptional ? undefined : lockedOffload.locationId,
      occurredAt,
      source: {
        sourceType: targetOptional ? "offload_optional_suspend" : "offload_optional_restore",
        sourceId: String(offloadId),
        idempotencyKey: `offload-optional:${companyId}:${offloadId}:${operationId}:${item.id}`,
      },
      actor: auditActor(input, targetOptional),
      allowNegativeStock: true,
    });
    journal.stage(buildStockMovement());
  }
  await inventoryRows.flush();
  await recordRestoredLinesTx(tx, restoredLines);
  await journal.flush();
  // Flip every voucher the offload's charges created. The container number is the
  // only stable handle those numbers carry, so the prefix set is matched exactly
  // as the offload writer produced it.
  const containerNumber = lockedContainer.containerNumber;
  const offloadVouchers = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        // Retired vouchers keep their family prefix (`…~DEL{id}`); they are not flipped.
        isNull(vouchers.deletedAt),
        or(...OFFLOAD_VOUCHER_PREFIXES.map((prefix) => like(vouchers.voucherNumber, `${prefix}-${containerNumber}-%`)))
      )
    );

  if (offloadVouchers.length > 0) {
    // Phase 22 (C), G10: posted ↔ optional is an edit of the posted vouchers —
    // refused (409, reverse instead) in a closed period, audited before/after
    // in this transaction otherwise.
    const voucherIds = offloadVouchers.map((voucher) => voucher.id);
    const resolveReason = () => (targetOptional ? "container-offload-suspended" : "container-offload-restored");
    await editPostedFactoryVoucherTx(
      tx,
      {
        companyId,
        voucherIds,
        reason: resolveReason(),
        actor: ledgerActor(input),
      },
      () => tx.update(vouchers).set({ optional: targetOptional }).where(inArray(vouchers.id, voucherIds))
    );
  }
  await tx.update(containerOffloads).set({ optional: targetOptional }).where(eq(containerOffloads.id, offloadId));

  let backInTransit = false;
  if (targetOptional) {
    // Suspending: the container returns to OTW only when no active offload is
    // left on it, so a second offload keeps the container marked as arrived.
    const remainingActive = await tx
      .select({ id: containerOffloads.id })
      .from(containerOffloads)
      .where(and(eq(containerOffloads.containerId, lockedContainer.id), eq(containerOffloads.optional, false)));

    if (remainingActive.length === 0) {
      backInTransit = true;
      await tx
        .update(containers)
        .set({ status: "OTW", offloadDate: null })
        .where(eq(containers.id, lockedContainer.id));
    }
  } else {
    // Unsuspending: the container is offloaded again, dated from this offload.
    const restoredDate = resolveRestoredDate(lockedOffload);
    await tx
      .update(containers)
      .set({ status: "OFFLOADED", offloadDate: restoredDate })
      .where(eq(containers.id, lockedContainer.id));
  }
  // Perpetual inventory (wave 8.2): the stock-in journal follows the active offloads.
  await syncContainerStockInTx(tx, companyId, lockedContainer.id);
  // Wave 15 (C1): an offload dated before the cut-over has no stock-in
  // journal; its suspension or restore is journalled now.
  const buildPostPreCutoverOffloadMovementTxInput = (): Parameters<typeof postPreCutoverOffloadMovementTx>[1] => ({
    companyId,
    containerId: lockedContainer.id,
    containerNumber: lockedContainer.containerNumber,
    offloadDate: bookedOffloadDate,
    locationId: lockedOffload.locationId,
    valueDelta: subLedgerDelta,
    mode: toggleMode(targetOptional, backInTransit),
    reason: targetOptional ? "Offload suspended" : "Offload restored",
    actor: requestActor(input),
  });
  await postPreCutoverOffloadMovementTx(tx, buildPostPreCutoverOffloadMovementTxInput());
  const buildOffloadOptionalToggleTxResult = () => ({
    optional: targetOptional,
    replayed: false,
    message: targetOptional ? suspendMessage() : restoreMessage(),
  });
  return buildOffloadOptionalToggleTxResult();
}

function auditActor(input: OffloadOptionalToggleInput, targetOptional: boolean) {
  return {
    userId: input.actorUserId ?? undefined,
    username: input.actorUsername ?? undefined,
    reason: targetOptional ? "Suspend container offload" : "Restore container offload",
  };
}

function resolveBookedOffloadDate(
  targetOptional: boolean,
  lockedContainer: { id: number; containerNumber: string; status: string; offloadDate: string | null },
  offloadOwnDate: string | null
) {
  return (targetOptional ? lockedContainer.offloadDate : null) ?? offloadOwnDate;
}

function requestActor(input: OffloadOptionalToggleInput) {
  return input.actorUserId ? { userId: String(input.actorUserId), username: input.actorUsername ?? "unknown" } : null;
}

function ledgerActor(input: OffloadOptionalToggleInput) {
  return { userId: input.actorUserId ?? null, username: input.actorUsername ?? null };
}

function toggleMode(targetOptional: boolean, backInTransit: boolean) {
  return targetOptional ? (backInTransit ? "toTransit" : "inPlace") : "fromTransit";
}

function resolveRestoredDate(lockedOffload: { id: number; locationId: number; optional: boolean; offloadedAt: Date }) {
  return lockedOffload.offloadedAt instanceof Date ? lockedOffload.offloadedAt.toISOString().split("T")[0] : utcToday();
}
