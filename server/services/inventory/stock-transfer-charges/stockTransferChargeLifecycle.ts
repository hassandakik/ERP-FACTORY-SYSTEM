import { suspendChargeJournals } from "./suspendChargeJournals";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { isTransferBaleUnit } from "@shared/stockTransferBaleUnit";
import { auditLog, companies, stockItems, stockTransferItems, stockTransferVouchers, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { applyStockTransferInventoryTx } from "../../../storage/stock-ops/applyStockTransferInventoryTx";
import {
  normalizeStockTransferCharges,
  chargeJournalLines,
  postStockTransferChargesTx,
  syncTransferEntries,
  type StockTransferChargeInput,
  type NormalizedStockTransferCharges,
} from "../stockTransferChargePosting";
import {
  assertUnchangedChargeSnapshot,
  stockChargeConflict,
  readChargeSnapshot,
  stockChargeState,
  writeChargeLifecycleState,
  type StockChargeLifecycleState,
} from "../stockTransferChargeLifecycleState";
import {
  allocationByItem,
  preserveReturnedTransferHistory,
  lockReversalLocations,
  reverseChargedTransferInventoryTx,
  reviseChargeInventoryTx,
  type ChargeCorrectionContext,
} from "./chargeCorrectionEffects";

import {
  assertFirstChargeOrder,
  assertFirstChargeStock,
  readFirstChargeStart,
  type ExpectedOrder,
} from "./firstChargeEligibility";

export interface LifecycleInput {
  expectedOrder?: ExpectedOrder;
  clearDraftCharges?: true;
  keepDraft?: boolean;
  companyId: number;
  transferId: number;
  userId: string;
  date: string;
  action: "attach" | "save-draft" | "finalize" | "revise" | "reverse" | "make-optional" | "reopen" | "repost";
  expectedRevision: number;
  requestId: string;
  digest: string;
  charges?: StockTransferChargeInput[];
}

async function lockOrder(tx: DbTransaction, input: LifecycleInput) {
  const [order] = await tx
    .select({ transfer: stockTransferVouchers, voucher: vouchers })
    .from(stockTransferVouchers)
    .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
    .where(
      and(
        eq(stockTransferVouchers.id, input.transferId),
        eq(vouchers.companyId, input.companyId),
        isNull(vouchers.deletedAt)
      )
    )
    .for("update");
  if (!order) throw new HttpError(404, "Stock Transfer Order not found.");
  if (order.transfer.workflowOrigin !== "stock_transfer_order")
    throw stockChargeConflict("This is not a charged Stock Transfer Order.");
  return order;
}

async function getOrderItems(tx: DbTransaction, transferId: number) {
  const rows = await tx
    .select()
    .from(stockTransferItems)
    .where(eq(stockTransferItems.transferId, transferId))
    .orderBy(stockTransferItems.sourceLocationId, stockTransferItems.stockItemId);
  if (!rows.length) throw stockChargeConflict("This order has no stock lines.");
  return rows.map((row) => {
    if (!row.sourceLocationId) throw stockChargeConflict("An original source location is missing.");
    return { ...row, sourceLocationId: row.sourceLocationId };
  });
}

type LockedOrder = Awaited<ReturnType<typeof lockOrder>>;
type ChargeTransition = {
  input: LifecycleInput;
  order: LockedOrder;
  previous: StockChargeLifecycleState;
  charges: NormalizedStockTransferCharges;
  revision: number;
  lastRequest: { id: string; digest: string };
};

async function readCostedOrderItems(tx: DbTransaction, transferId: number) {
  return (await getOrderItems(tx, transferId)).map((row) => {
    if (row.valueMoved == null) throw stockChargeConflict("Exact source costs were not recorded.");
    return { ...row, valueMoved: row.valueMoved };
  });
}

async function verifyOrderBales(
  tx: DbTransaction,
  input: LifecycleInput,
  rows: Awaited<ReturnType<typeof getOrderItems>>
) {
  const itemIds = [...new Set(rows.map((row) => row.stockItemId))];
  const eligibleItems = await tx
    .select({ uom: stockItems.uom })
    .from(stockItems)
    .where(
      and(eq(stockItems.companyId, input.companyId), inArray(stockItems.id, itemIds), isNull(stockItems.deletedAt))
    )
    .for("share");
  if (
    eligibleItems.length !== itemIds.length ||
    eligibleItems.some((item) => !item.uom || !isTransferBaleUnit(item.uom))
  ) {
    throw stockChargeConflict("Every order item must still be a bale item in the active company.");
  }
}

async function finalizeChargedDraft(tx: DbTransaction, change: ChargeTransition) {
  const {
    input,
    order: { transfer, voucher },
    previous,
  } = change;
  const rows = await getOrderItems(tx, transfer.id);
  await verifyOrderBales(tx, input, rows);
  await tx.execute(
    sql`SELECT public.erp_assert_accounting_date_open(${input.companyId}, ${voucher.voucherDate}::date)`
  );
  // Transient under the order lock. Other writers never see this state; on
  // failure the draft marker, stock, voucher and any journal all roll back.
  await tx
    .update(stockTransferVouchers)
    .set({ chargeLifecycle: { ...previous, status: "finalizing" } })
    .where(eq(stockTransferVouchers.id, transfer.id));
  await applyStockTransferInventoryTx(tx, {
    companyId: input.companyId,
    transferId: transfer.id,
    sourceVoucherId: voucher.id,
    destinationLocationId: transfer.destinationLocationId,
    items: rows,
    allowNegativeInventory: false,
    requireNonnegativeDestination: true,
    chargeRevision: previous.suspendedJournalIds || previous.reopenedFromJournalId ? change.revision : undefined,
  });
  await tx.update(vouchers).set({ optional: false }).where(eq(vouchers.id, voucher.id));
  await tx
    .update(stockTransferVouchers)
    .set({ inventoryApplied: true })
    .where(eq(stockTransferVouchers.id, transfer.id));
  if (input.clearDraftCharges) return clearDraftCharges(tx, change);
  return postFirstCharges(tx, change);
}

async function postFirstCharges(tx: DbTransaction, change: ChargeTransition) {
  const { input, order, previous, revision, lastRequest, charges } = change;
  const { transfer, voucher } = order;
  const posted = await postStockTransferChargesTx(tx, {
    companyId: input.companyId,
    transferId: transfer.id,
    transferVoucherNumber: voucher.voucherNumber,
    revision: previous.suspendedJournalIds || previous.reopenedFromJournalId ? revision : undefined,
    date: voucher.voucherDate,
    locationId: transfer.destinationLocationId,
    actorUserId: input.userId,
    charges,
    fingerprint: previous.createFingerprint ?? input.digest,
    items: await readCostedOrderItems(tx, transfer.id),
  });
  const next = stockChargeState(posted.chargeLifecycle);
  if (!next) throw stockChargeConflict("The charge posting lacks its stock snapshot.");
  await writeChargeLifecycleState(tx, input, {
    ...next,
    revision,
    lastRequest,
  });
  return { status: next.status, revision, journalId: posted.chargeVoucherId };
}

async function clearDraftCharges(tx: DbTransaction, { input, previous }: ChargeTransition) {
  await tx
    .update(stockTransferVouchers)
    .set({ chargeLifecycle: null })
    .where(eq(stockTransferVouchers.id, input.transferId));
  await tx.insert(auditLog).values({
    companyId: input.companyId,
    userId: input.userId,
    username: input.userId,
    action: "clear-draft-charges",
    tableName: "stock_transfer_charge_lifecycle",
    recordId: input.transferId,
    recordIdentifier: String(input.transferId),
    changes: { chargeLifecycle: { old: previous, new: null } },
  });
  return { status: "cleared" as const, revision: previous.revision + 1 };
}

async function applyDraftTransition(tx: DbTransaction, change: ChargeTransition) {
  const {
    input,
    order: { transfer, voucher },
    previous,
    revision,
    charges,
    lastRequest,
  } = change;
  if (previous.status !== "draft" || voucher.optional !== true || transfer.inventoryApplied)
    throw stockChargeConflict("This order is not a charged draft.");
  if (input.clearDraftCharges) {
    if (
      transfer.inventoryApplied !== false ||
      transfer.chargeVoucherId != null ||
      transfer.chargePosting != null ||
      previous.lastJournalId != null ||
      charges.length
    ) {
      throw stockChargeConflict("Only unposted draft charges can be removed.");
    }
    return input.action === "finalize" ? finalizeChargedDraft(tx, change) : clearDraftCharges(tx, change);
  }
  if (!charges.length) throw new HttpError(400, "A charged draft needs at least one valid charge.");
  await chargeJournalLines(tx, input.companyId, charges);
  if (input.action === "finalize") return finalizeChargedDraft(tx, change);
  const next: StockChargeLifecycleState = { ...previous, status: "draft", revision, charges, lastRequest };
  await writeChargeLifecycleState(tx, input, next);
  return { status: next.status, revision };
}

async function applyPostedTransition(tx: DbTransaction, change: ChargeTransition, action: "revise") {
  const {
    input,
    order: { transfer, voucher },
    previous,
    revision,
    lastRequest,
    charges,
  } = change;
  if (previous.status !== "posted" || voucher.optional !== false || transfer.inventoryApplied !== true)
    throw stockChargeConflict("Only a posted charged order can be revised or reversed.");
  if (input.date < voucher.voucherDate) throw stockChargeConflict("The correction cannot predate the original order.");
  await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${input.companyId}, ${input.date}::date)`);
  const items = await readCostedOrderItems(tx, transfer.id);
  const snapshot = await readChargeSnapshot(
    tx,
    input.companyId,
    transfer.destinationLocationId,
    items.map((line) => line.stockItemId)
  );
  assertUnchangedChargeSnapshot(previous.snapshot, snapshot);
  if (!charges.length) throw stockChargeConflict("Use Cancel posting to remove all posted charges.");
  const { lines } = await chargeJournalLines(tx, input.companyId, charges);
  const context: ChargeCorrectionContext = {
    companyId: input.companyId,
    transferId: transfer.id,
    userId: input.userId,
    date: voucher.voucherDate,
    action,
    revision,
    locationId: transfer.destinationLocationId,
    reference: voucher.voucherNumber,
  };
  const older = allocationByItem(items, previous.charges);
  const inline = transfer.chargeVoucherId === voucher.id;
  if (!inline) {
    if (!transfer.chargeVoucherId) throw stockChargeConflict("Missing charge reference.");
    await suspendChargeJournals(tx, input.companyId, transfer.id, transfer.chargeVoucherId, voucher.voucherNumber);
  }
  await syncTransferEntries(tx, input.companyId, transfer.id, lines, inline);
  if (!inline)
    await tx
      .update(stockTransferVouchers)
      .set({ chargeVoucherId: voucher.id })
      .where(eq(stockTransferVouchers.id, transfer.id));
  const journal = { id: voucher.id, number: voucher.voucherNumber };
  await reviseChargeInventoryTx(tx, context, journal.number, snapshot, {
    previous: older,
    next: allocationByItem(items, charges),
  });
  const next: StockChargeLifecycleState = {
    status: "posted",
    revision,
    charges,
    lastRequest,
    lastJournalId: journal.id,
    snapshot: await readChargeSnapshot(
      tx,
      input.companyId,
      transfer.destinationLocationId,
      items.map((line) => line.stockItemId)
    ),
  };
  await writeChargeLifecycleState(tx, input, next);
  return { status: next.status, revision, journalId: journal.id };
}

async function reopenReturnedOrder(tx: DbTransaction, change: ChargeTransition) {
  const {
    input,
    order: { transfer, voucher },
    previous,
    charges,
    revision,
    lastRequest,
  } = change;
  if (
    previous.status !== "reversed" ||
    !previous.lastJournalId ||
    !transfer.chargeVoucherId ||
    !transfer.inventoryApplied ||
    voucher.optional !== false ||
    previous.charges.length
  )
    throw stockChargeConflict("Refresh the order to verify its completed reversal.");
  if (charges.length) await chargeJournalLines(tx, input.companyId, charges);
  await tx.execute(
    sql`SELECT public.erp_assert_accounting_date_open(${input.companyId}, ${voucher.voucherDate}::date)`
  );
  const items = await readCostedOrderItems(tx, transfer.id);
  await verifyOrderBales(tx, input, items);
  await preserveReturnedTransferHistory(
    tx,
    input.companyId,
    transfer.id,
    transfer.destinationLocationId,
    voucher.voucherNumber,
    voucher.voucherDate,
    revision,
    items
  );
  const state: StockChargeLifecycleState = {
    status: "draft",
    revision,
    charges,
    lastRequest,
    reopenedFromJournalId: previous.lastJournalId,
    createFingerprint: (transfer.chargePosting as { fingerprint?: string } | null)?.fingerprint,
  };
  await tx
    .update(stockTransferVouchers)
    .set({
      inventoryApplied: false,
      chargePosting: null,
      chargeVoucherId: null,
      chargeLifecycle: { ...state, status: "finalizing" },
    })
    .where(eq(stockTransferVouchers.id, transfer.id));
  await tx.update(vouchers).set({ optional: true }).where(eq(vouchers.id, voucher.id));
  await writeChargeLifecycleState(tx, input, state);
  if (input.action === "reopen") return { status: state.status, revision };
  return finalizeChargedDraft(tx, {
    ...change,
    previous: state,
    input: charges.length ? input : { ...input, clearDraftCharges: true },
  });
}

async function makeOptional(tx: DbTransaction, change: ChargeTransition) {
  const {
    input,
    order: { transfer, voucher },
    previous,
    charges,
    revision,
    lastRequest,
  } = change;
  if (
    previous.status !== "posted" ||
    voucher.optional !== false ||
    !transfer.inventoryApplied ||
    !charges.length ||
    !transfer.chargeVoucherId ||
    !previous.charges.length
  )
    throw stockChargeConflict("Only a posted order with charges can return to Optional.");
  await chargeJournalLines(tx, input.companyId, charges);
  await tx.execute(
    sql`SELECT public.erp_assert_accounting_date_open(${input.companyId}, ${voucher.voucherDate}::date)`
  );
  const items = await readCostedOrderItems(tx, transfer.id);
  await lockReversalLocations(tx, transfer.destinationLocationId, items);
  const snapshot = await readChargeSnapshot(
    tx,
    input.companyId,
    transfer.destinationLocationId,
    items.map((line) => line.stockItemId)
  );
  assertUnchangedChargeSnapshot(previous.snapshot, snapshot);
  const context: ChargeCorrectionContext = {
    companyId: input.companyId,
    transferId: transfer.id,
    userId: input.userId,
    date: input.date,
    action: "reverse",
    makeOptional: true,
    revision,
    locationId: transfer.destinationLocationId,
    reference: voucher.voucherNumber,
  };
  await reverseChargedTransferInventoryTx(tx, context, {
    number: voucher.voucherNumber,
    snapshot,
    items,
    charges: allocationByItem(items, previous.charges),
  });
  const inline = transfer.chargeVoucherId === voucher.id;
  const suspendedJournalIds = inline
    ? []
    : await suspendChargeJournals(tx, input.companyId, transfer.id, transfer.chargeVoucherId);
  if (inline) {
    await syncTransferEntries(tx, input.companyId, transfer.id, [], true);
    await tx.execute(sql`DELETE FROM inventory_value_movements WHERE company_id=${input.companyId}
      AND source_number=${voucher.voucherNumber} AND split_part(source_id,':',1)=${String(transfer.id)}
      AND source_type IN ('stock-transfer-order-charges','stock-transfer-order-charge-correction') AND quantity_delta=0`);
  }
  const state: StockChargeLifecycleState = {
    status: "draft",
    revision,
    charges,
    lastRequest,
    suspendedJournalIds,
    createFingerprint:
      previous.createFingerprint ?? (transfer.chargePosting as { fingerprint?: string } | null)?.fingerprint,
  };
  await tx
    .update(stockTransferVouchers)
    .set({
      inventoryApplied: false,
      chargePosting: null,
      chargeVoucherId: null,
      chargeLifecycle: { ...state, status: "finalizing" },
    })
    .where(eq(stockTransferVouchers.id, transfer.id));
  await tx.update(vouchers).set({ optional: true }).where(eq(vouchers.id, voucher.id));
  await writeChargeLifecycleState(tx, input, state);
  return { status: state.status, revision };
}

async function attachCharges(tx: DbTransaction, input: LifecycleInput, order: LockedOrder) {
  if (input.expectedRevision !== 0 || !input.charges?.length || typeof input.keepDraft !== "boolean") {
    throw new HttpError(400, "Provide the first charges and the original order details.");
  }
  const [company] = await tx
    .select({ type: companies.companyType })
    .from(companies)
    .where(eq(companies.id, input.companyId))
    .for("share");
  if (!company || company.type === "supplier_partner" || company.type === "retail") {
    throw new HttpError(403, "This company does not support manual Stock Transfer Order charges.");
  }
  const rows = await getOrderItems(tx, input.transferId);
  assertFirstChargeOrder(order, rows, input.expectedOrder);
  await verifyOrderBales(tx, input, rows);
  const previous = await readFirstChargeStart(tx, input.companyId, input.transferId);
  const change: ChargeTransition = {
    input,
    order,
    previous,
    charges: normalizeStockTransferCharges(input.charges),
    revision: previous.revision + 1,
    lastRequest: { id: input.requestId, digest: input.digest },
  };
  if (order.voucher.optional) {
    return input.keepDraft ? applyDraftTransition(tx, change) : finalizeChargedDraft(tx, change);
  }
  if (input.keepDraft) throw stockChargeConflict("A posted transfer cannot become a draft.");
  await tx.execute(
    sql`SELECT public.erp_assert_accounting_date_open(${input.companyId}, ${order.voucher.voucherDate}::date)`
  );
  await assertFirstChargeStock(tx, input.companyId, order, rows);
  return postFirstCharges(tx, change);
}

function nextCharges(input: LifecycleInput, previous: StockChargeLifecycleState) {
  if (input.action === "reverse") return previous.charges;
  return input.charges ? normalizeStockTransferCharges(input.charges) : previous.charges;
}

export async function changeStockTransferChargeLifecycleTx(tx: DbTransaction, input: LifecycleInput) {
  if (
    input.clearDraftCharges &&
    ((input.action !== "save-draft" && input.action !== "finalize") || input.charges?.length !== 0)
  ) {
    throw stockChargeConflict("Confirm removal of all draft charges before continuing.");
  }
  const order = await lockOrder(tx, input);
  const previous = stockChargeState(order.transfer.chargeLifecycle);
  if (!previous && input.action === "attach") return attachCharges(tx, input, order);
  if (!previous) throw stockChargeConflict("Verified charge history is not available for this order.");
  if (previous.lastRequest?.id === input.requestId) {
    if (previous.lastRequest.digest !== input.digest)
      throw stockChargeConflict("This request ID already has different details.");
    return { status: previous.status, revision: previous.revision, journalId: previous.lastJournalId, replayed: true };
  }
  if (input.action === "attach" || previous.revision !== input.expectedRevision)
    throw stockChargeConflict("The order changed. Refresh it before continuing.");
  const change: ChargeTransition = {
    input,
    order,
    previous,
    charges: nextCharges(input, previous),
    revision: previous.revision + 1,
    lastRequest: { id: input.requestId, digest: input.digest },
  };
  if (input.action === "save-draft" || input.action === "finalize") return applyDraftTransition(tx, change);
  if (input.action === "reopen" || input.action === "repost") return reopenReturnedOrder(tx, change);
  if (input.action === "make-optional" || input.action === "reverse") return makeOptional(tx, change);
  return applyPostedTransition(tx, change, input.action);
}
