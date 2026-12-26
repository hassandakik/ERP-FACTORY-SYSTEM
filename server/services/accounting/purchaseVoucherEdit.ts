/**
 * One edit of a container Purchase voucher on the caller's transaction: the one
 * way the live route (PATCH /api/vouchers/:id/purchase) and the replay of an
 * edit made offline on a PC (server/edge/purchaseEditApply.ts, owner
 * decision 2026-11-21) change one. Wave 7: the purchase order's line items and
 * total, the container totals, the voucher and its goods lines, goods in
 * transit and the audit row change together, in the correction policy's open
 * period.
 */
import { eq } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import type Decimal from "decimal.js";
import { containers, purchaseOrders, poLineItems, vouchers, voucherEntries, type Voucher } from "@shared/schema";
import { restateVoucherEntryAmountsTx } from "./replaceVoucherEntriesTx";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpHandlers";
import { parseMoneyInput, sumMoney, toMoney } from "../../lib/money";
import { buildItemLevelChanges } from "../../routes/helpers/_helpers";
import { syncPurchaseOrderGitTx } from "./perpetualInventory/stockReceipts";
import { assertHistoricalUsdPurchaseCost } from "./zambia/zambiaPurchaseCurrencyGuard";
import { assertVoucherEditableTx, recordVoucherEditAuditTx } from "./voucherCorrection";
import type { EditVersionCheck } from "./voucher/assertEditVersion";

/** The columns a voucher edit may set, checked against the vouchers table. */
type VoucherUpdate = PgUpdateSetSource<typeof vouchers>;

/**
 * Each line's quantity and rate as exact Decimals, read as parseFloat reads
 * them; null when any line does not parse, which used to be written as NaN.
 */
export function parseItemAmounts(items: Array<{ quantity: unknown; rate: unknown }>) {
  const parsed: Array<{ quantity: Decimal; rate: Decimal }> = [];
  for (const item of items) {
    const quantity = parseMoneyInput(item.quantity);
    const rate = parseMoneyInput(item.rate);
    if (!quantity || !rate) return null;
    parsed.push({ quantity, rate });
  }
  return parsed;
}

export interface PurchaseVoucherItem {
  stockItemId?: number | null;
  itemName: string;
  /** As the client sent it (a decimal string, or a number from older screens). */
  quantity: string;
  rate: string;
}

export async function updatePurchaseVoucherTx(
  tx: DbTransaction,
  {
    voucherId: id,
    existingVoucher,
    voucherDate,
    description,
    items,
    actor,
    versionCheck,
  }: {
    voucherId: number;
    existingVoucher: Voucher;
    voucherDate: string | undefined;
    description: string | undefined;
    items: PurchaseVoucherItem[];
    actor: { userId: string | null | undefined; username: string | null | undefined };
    versionCheck?: EditVersionCheck;
  }
) {
  const [po] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.voucherId, id)).limit(1);
  if (!po) throw new HttpError(404, "Associated purchase order not found");
  assertHistoricalUsdPurchaseCost(po.currency);
  const amounts = parseItemAmounts(items);
  if (!amounts) throw new HttpError(400, "Invalid amount");
  const lineTotals = amounts.map(({ quantity, rate }) => quantity.times(rate));
  const totalAmount = sumMoney(lineTotals);
  const poItemsData = items.map((item, index) => {
    const lineTotal = lineTotals[index];
    return {
      poId: po.id,
      stockItemId: item.stockItemId || 0,
      itemName: item.itemName,
      quantity: item.quantity,
      rate: item.rate,
      lineTotal: lineTotal.toFixed(2),
    };
  });

  // Wave 7: line items, PO, container totals, the voucher and its lines,
  // goods in transit and the audit row commit together. Before, each was an
  // autocommit write and the voucher's lines were never changed, so the
  // header total disagreed with its lines after an edit.
  if (po.containerId != null) {
    await tx.select({ id: containers.id }).from(containers).where(eq(containers.id, po.containerId)).for("update");
  }
  const [lockedPO] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, po.id)).for("update");
  if (!lockedPO || lockedPO.voucherId !== id) {
    throw new HttpError(409, "Purchase order changed concurrently. Reload and try again.");
  }
  // Phase 22 (B), PE9/G4: open-period edit, audited below; closed period → 409.
  const editContext = await assertVoucherEditableTx(tx, id, {
    companyId: existingVoucher.companyId,
    newVoucherDate: voucherDate ?? null,
    versionCheck,
  });
  const oldPOTotal = toMoney(lockedPO.itemsTotal);
  const difference = totalAmount.minus(oldPOTotal);

  const _oldPOItems = await tx.select().from(poLineItems).where(eq(poLineItems.poId, po.id));
  await tx.delete(poLineItems).where(eq(poLineItems.poId, po.id));
  await tx.insert(poLineItems).values(poItemsData);
  await tx
    .update(purchaseOrders)
    .set({ itemsTotal: totalAmount.toFixed(2) })
    .where(eq(purchaseOrders.id, po.id));

  const [container] = await tx.select().from(containers).where(eq(containers.id, po.containerId)).limit(1);
  if (container) {
    const newContainerItemsTotal = toMoney(container.itemsTotal).plus(difference);
    const newContainerGrandTotal = newContainerItemsTotal.plus(toMoney(container.chargesTotal));
    await tx
      .update(containers)
      .set({ itemsTotal: newContainerItemsTotal.toFixed(2), grandTotal: newContainerGrandTotal.toFixed(2) })
      .where(eq(containers.id, po.containerId));
  }

  const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, id));
  await moveGoodsLinesTx(tx, { lockedPO, entries, difference });

  // The header total is the voucher's debit side as it now stands.
  const finalEntries = await tx
    .select({ debitAmount: voucherEntries.debitAmount })
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, id));
  const voucherUpdates: VoucherUpdate = {
    totalAmount:
      finalEntries.length > 0 ? sumMoney(finalEntries.map((e) => e.debitAmount)).toFixed(2) : totalAmount.toFixed(2),
  };
  setVoucherDate(voucherDate, voucherUpdates, description);
  const updatedRows = await tx.update(vouchers).set(voucherUpdates).where(eq(vouchers.id, id)).returning();
  // Perpetual inventory (wave 8.2): goods in transit follows the edited PO voucher.
  await syncPurchaseOrderGitTx(tx, existingVoucher.companyId, po.id);
  const _itemDiff = await buildItemLevelChanges(
    _oldPOItems.map((it) => ({
      stockItemId: it.stockItemId,
      itemName: it.itemName,
      quantity: it.quantity,
      rate: it.rate,
      lineTotal: it.lineTotal,
    })),
    poItemsData.map((it) => ({
      stockItemId: it.stockItemId,
      itemName: it.itemName,
      quantity: it.quantity,
      rate: it.rate,
      lineTotal: it.lineTotal,
    }))
  );
  // Phase 22 (B): one audit row — the full before/after snapshot of the
  // correction policy with the readable PO changes.
  await recordVoucherEditAuditTx(tx, {
    voucherId: id,
    before: editContext.before,
    actor: { userId: actor.userId, username: actor.username, companyId: existingVoucher.companyId },
    reason: "Purchase voucher update",
    extra: { ...headerChanges(existingVoucher, updatedRows[0]), ..._itemDiff },
  });
  return updatedRows;
}

/**
 * The voucher carries the PO's charges as well as its items, so an item change
 * moves the goods lines (first purchases debit, first non-freight credit) by the
 * same difference; freight lines are left as they are. The voucher stays
 * balanced. A voucher with no lines posts nothing; only its header follows the PO.
 */
async function moveGoodsLinesTx(
  tx: DbTransaction,
  {
    lockedPO,
    entries,
    difference,
  }: {
    lockedPO: typeof purchaseOrders.$inferSelect;
    entries: (typeof voucherEntries.$inferSelect)[];
    difference: ReturnType<typeof toMoney>;
  }
) {
  if (difference.isZero() || entries.length === 0) return;
  const freightAccountIds = new Set(
    [lockedPO.freightOwnAccountId, lockedPO.freightParentAccountId].filter((v): v is number => v != null)
  );
  const isFreight = (entry: (typeof entries)[number]) =>
    (entry.ledgerAccountId != null && freightAccountIds.has(entry.ledgerAccountId)) ||
    (entry.narration ?? "").startsWith("Freight");
  const goodsDebit = entries.find((e) => toMoney(e.debitAmount).gt(0) && !isFreight(e));
  const goodsCredit = entries.find((e) => toMoney(e.creditAmount).gt(0) && !isFreight(e));
  if (!goodsDebit || !goodsCredit) {
    throw new HttpError(409, "The purchase voucher has no goods lines to adjust; edit the purchase order instead.");
  }
  const newDebit = toMoney(goodsDebit.debitAmount).plus(difference);
  const newCredit = toMoney(goodsCredit.creditAmount).plus(difference);
  if (newDebit.lt(0) || newCredit.lt(0)) {
    throw new HttpError(400, "The new items total is below the purchase voucher's other lines");
  }
  await restateVoucherEntryAmountsTx(tx, {
    voucherId: goodsDebit.voucherId,
    entryId: goodsDebit.id,
    amounts: { debitAmount: newDebit.toFixed(2) },
  });
  await restateVoucherEntryAmountsTx(tx, {
    voucherId: goodsCredit.voucherId,
    entryId: goodsCredit.id,
    amounts: { creditAmount: newCredit.toFixed(2) },
  });
}

function headerChanges(before: Voucher, after: Voucher) {
  const changes: Record<string, { old: unknown; new: unknown }> = {};
  if (before.voucherDate !== after.voucherDate) changes.date = { old: before.voucherDate, new: after.voucherDate };
  if (before.totalAmount !== after.totalAmount) {
    changes.totalAmount = { old: before.totalAmount, new: after.totalAmount };
  }
  if (before.description !== after.description) {
    changes.description = { old: before.description ?? "", new: after.description ?? "" };
  }
  return changes;
}

function setVoucherDate(
  voucherDate: string | undefined,
  voucherUpdates: VoucherUpdate,
  description: string | undefined
) {
  if (voucherDate !== undefined) voucherUpdates.voucherDate = voucherDate;
  if (description !== undefined) voucherUpdates.description = description;
}
