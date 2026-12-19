import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { isTransferBaleUnit } from "@shared/stockTransferBaleUnit";
import { stockItems, stockTransferItems, stockTransferVouchers, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { toMoney, MoneyDecimal } from "../../../lib/money";
import { applyStockTransferInventoryTx } from "../../../storage/stock-ops/applyStockTransferInventoryTx";
import {
  normalizeStockTransferCharges,
  chargeJournalLines,
  postStockTransferChargesTx,
  type StockTransferChargeInput,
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
  lockReversalLocations,
  postChargeCorrectionJournal,
  reverseChargedTransferInventoryTx,
  reviseChargeInventoryTx,
  type ChargeCorrectionContext,
} from "./chargeCorrectionEffects";

export interface LifecycleInput {
  companyId: number;
  transferId: number;
  userId: string;
  date: string;
  action: "save-draft" | "finalize" | "revise" | "reverse";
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

export async function changeStockTransferChargeLifecycleTx(tx: DbTransaction, input: LifecycleInput) {
  const { transfer, voucher } = await lockOrder(tx, input);
  const previous = stockChargeState(transfer.chargeLifecycle);
  if (!previous) throw stockChargeConflict("Verified charge history is not available for this order.");
  if (previous.lastRequest?.id === input.requestId) {
    if (previous.lastRequest.digest !== input.digest)
      throw stockChargeConflict("This request ID already has different details.");
    return { status: previous.status, revision: previous.revision, journalId: previous.lastJournalId, replayed: true };
  }
  if (previous.revision !== input.expectedRevision)
    throw stockChargeConflict("The order changed. Refresh it before continuing.");
  const isDraft = previous.status === "draft" && voucher.optional === true && !transfer.inventoryApplied;
  const isPosted = previous.status === "posted" && voucher.optional === false && transfer.inventoryApplied === true;
  const revision = previous.revision + 1;
  const lastRequest = { id: input.requestId, digest: input.digest };
  const charges =
    input.action === "reverse" ? [] : input.charges ? normalizeStockTransferCharges(input.charges) : previous.charges;
  if (input.action === "save-draft" || input.action === "finalize") {
    if (!isDraft) throw stockChargeConflict("This order is not a charged draft.");
    if (!charges.length) throw new HttpError(400, "A charged draft needs at least one valid charge.");
    await chargeJournalLines(tx, input.companyId, charges);
    if (input.action === "save-draft") {
      const next: StockChargeLifecycleState = { ...previous, status: "draft", revision, charges, lastRequest };
      await writeChargeLifecycleState(tx, input.companyId, input.transferId, input.userId, input.action, next);
      return { status: next.status, revision };
    }
    const rows = await getOrderItems(tx, transfer.id);
    const itemIds = [...new Set(rows.map((row) => row.stockItemId))];
    const eligibleItems = await tx.select({ uom: stockItems.uom }).from(stockItems).where(and(
      eq(stockItems.companyId, input.companyId), inArray(stockItems.id, itemIds), isNull(stockItems.deletedAt)
    )).for("share");
    if (eligibleItems.length !== itemIds.length || eligibleItems.some((item) => !item.uom || !isTransferBaleUnit(item.uom))) {
      throw stockChargeConflict("Every draft item must still be a bale item in the active company.");
    }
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
    });
    await tx.update(vouchers).set({ optional: false }).where(eq(vouchers.id, voucher.id));
    await tx
      .update(stockTransferVouchers)
      .set({ inventoryApplied: true })
      .where(eq(stockTransferVouchers.id, transfer.id));
    const posted = await postStockTransferChargesTx(tx, {
      companyId: input.companyId,
      transferId: transfer.id,
      transferVoucherNumber: voucher.voucherNumber,
      date: voucher.voucherDate,
      locationId: transfer.destinationLocationId,
      actorUserId: input.userId,
      charges,
      fingerprint: previous.createFingerprint ?? input.digest,
      items: (await getOrderItems(tx, transfer.id)).map((row) => {
        if (row.valueMoved == null) throw stockChargeConflict("Exact source costs were not recorded.");
        return { ...row, valueMoved: row.valueMoved };
      }),
    });
    const next = stockChargeState(posted.chargeLifecycle);
    if (!next) throw stockChargeConflict("The charge posting lacks its stock snapshot.");
    await writeChargeLifecycleState(tx, input.companyId, input.transferId, input.userId, input.action, {
      ...next,
      revision,
      lastRequest,
    });
    return { status: next.status, revision, journalId: posted.chargeVoucherId };
  }

  if (!isPosted) throw stockChargeConflict("Only a posted charged order can be revised or reversed.");
  if (input.date < voucher.voucherDate) throw stockChargeConflict("The correction cannot predate the original order.");
  await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${input.companyId}, ${input.date}::date)`);
  const items = (await getOrderItems(tx, transfer.id)).map((row) => {
    if (row.valueMoved == null) throw stockChargeConflict("Exact source costs were not recorded.");
    return { ...row, valueMoved: row.valueMoved };
  });
  if (input.action === "reverse") await lockReversalLocations(tx, transfer.destinationLocationId, items);
  const snapshot = await readChargeSnapshot(
    tx,
    input.companyId,
    transfer.destinationLocationId,
    items.map((line) => line.stockItemId)
  );
  assertUnchangedChargeSnapshot(previous.snapshot, snapshot);
  if (charges.length) await chargeJournalLines(tx, input.companyId, charges);
  const context: ChargeCorrectionContext = {
    companyId: input.companyId,
    transferId: transfer.id,
    userId: input.userId,
    date: input.date,
    action: input.action,
    revision,
    locationId: transfer.destinationLocationId,
    reference: voucher.voucherNumber,
  };
  const older = allocationByItem(items, previous.charges);
  const journal = await postChargeCorrectionJournal(tx, context, previous.charges, charges);
  if (input.action === "reverse") {
    await reverseChargedTransferInventoryTx(tx, context, journal.number, snapshot, items, older);
  } else {
    await reviseChargeInventoryTx(tx, context, journal.number, snapshot, older, allocationByItem(items, charges));
  }
  const next: StockChargeLifecycleState = {
    status: input.action === "reverse" ? "reversed" : "posted",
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
  await writeChargeLifecycleState(tx, input.companyId, input.transferId, input.userId, input.action, next);
  return { status: next.status, revision, journalId: journal.id };
}
