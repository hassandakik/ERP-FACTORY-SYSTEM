import { and, eq, or } from "drizzle-orm";
import { softDeleteVoucherTx } from "../accounting/voucher/voucherSoftDelete";
import { db, type DbTransaction } from "../../db";
import type Decimal from "decimal.js";
import {
  interCompanyTransfers,
  intercompanyPaymentRequests,
  stockTransferItems,
  stockTransferVouchers,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { journalStockTransferLeg, nextStockTransferRevision } from "../inventory/stockTransferJournal";
import { postTransferResidualTx, reverseTransferLegExactTx } from "../inventory/conservedStockTransfer";
import { lineValueMoved, reversalDate } from "../inventory/value-exact-reversal/valueExactReversal";
import { applyEmployeeBalanceDeltasTx } from "../accounting/employeeBalancePosting";
import {
  StockTransferDeletionError,
  sortStockTransferDeletionItems,
  assertPersistedTransferScope,
} from "./stockTransferDeletionHelpers";
export { StockTransferDeletionError, sortStockTransferDeletionItems } from "./stockTransferDeletionHelpers";

export interface StockTransferDeletionResult {
  handled: true;
  replayed: boolean;
  voucher: typeof vouchers.$inferSelect;
  entries: Array<typeof voucherEntries.$inferSelect>;
  reversedInventory: boolean;
  transferId: number | null;
}

export function isStockTransferVoucherType(value: string | null | undefined): boolean {
  return value === "Stock Transfer" || value === "StockTransfer" || value === "Transfer";
}

export function shouldReverseStockTransferOnDelete(input: {
  inventoryApplied: boolean | null | undefined;
  optional: boolean | null | undefined;
}): boolean {
  // inventoryApplied is authoritative for current records. The non-optional
  // fallback preserves deletion behavior for transfers created before that
  // lifecycle flag existed.
  return input.inventoryApplied === true || input.optional !== true;
}

/**
 * Deletes a stock-transfer voucher under one transaction-owned lifecycle lock.
 *
 * The voucher row is locked first, followed by the transfer header and item
 * rows. A second delete waits and then sees deletedAt, so inventory reversal is
 * performed at most once.
 */
export async function deleteStockTransferVoucher(input: {
  companyId: number;
  voucherId: number;
  /** Reuse a trusted caller transaction so approval, reversal, audit and receipt commit together. */
  existingTx?: DbTransaction;
  /**
   * Wave 16 (B): writes the delete's audit row in the deleting transaction
   * (not called on a replay); a failure rolls the delete back.
   */
  audit?: (
    tx: DbTransaction,
    deleted: { voucher: typeof vouchers.$inferSelect; entries: (typeof voucherEntries.$inferSelect)[] }
  ) => Promise<void>;
}): Promise<StockTransferDeletionResult> {
  const companyId = Number(input.companyId);
  const voucherId = Number(input.voucherId);
  if (!Number.isInteger(companyId) || companyId <= 0) {
    throw new StockTransferDeletionError("COMPANY_REQUIRED", "No company selected", 400);
  }
  if (!Number.isInteger(voucherId) || voucherId <= 0) {
    throw new StockTransferDeletionError("VOUCHER_ID_INVALID", "Invalid voucher ID", 400);
  }

  const work = async (tx: DbTransaction): Promise<StockTransferDeletionResult> => {
    return deleteTransferTx(tx, input, companyId, voucherId);
  };
  return input.existingTx ? work(input.existingTx) : db.transaction(work);
}

function transferItemAmounts(item: { row: typeof stockTransferItems.$inferSelect }) {
  const quantity = Number(item.row.quantity);
  const rate = Number(item.row.rate ?? 0);
  // Wave 11: the exact value the line moved (legacy lines: their total).
  const storedValue = lineValueMoved({
    valueMoved: item.row.valueMoved,
    total: item.row.totalAmount ?? quantity * rate,
  }).toNumber();
  if (
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(rate) ||
    rate < 0 ||
    !Number.isFinite(storedValue) ||
    storedValue < 0
  ) {
    throw new StockTransferDeletionError(
      "STOCK_TRANSFER_ITEM_INVALID",
      `Stock transfer item ${item.row.id} has invalid quantity, rate, or value`,
      409
    );
  }

  return { quantity, rate, storedValue };
}

async function reverseAppliedTransfer(
  tx: DbTransaction,
  companyId: number,
  lockedVoucher: typeof vouchers.$inferSelect,
  transfer: typeof stockTransferVouchers.$inferSelect,
  transferItems: (typeof stockTransferItems.$inferSelect)[]
) {
  const destinationLocationId = Number(transfer.destinationLocationId);
  if (!Number.isInteger(destinationLocationId) || destinationLocationId <= 0) {
    throw new StockTransferDeletionError(
      "STOCK_TRANSFER_DESTINATION_MISSING",
      "Stock transfer is missing its destination location",
      409
    );
  }

  const scopedItems = transferItems.map((item) => {
    const sourceLocationId = Number(item.sourceLocationId ?? transfer.sourceLocationId);
    if (!Number.isInteger(sourceLocationId) || sourceLocationId <= 0) {
      throw new StockTransferDeletionError(
        "STOCK_TRANSFER_SOURCE_MISSING",
        `Stock transfer item ${item.id} is missing its source location`,
        409
      );
    }
    return { sourceLocationId, stockItemId: item.stockItemId, row: item };
  });

  await assertPersistedTransferScope({
    tx,
    companyId,
    destinationLocationId,
    items: scopedItems,
  });

  const canonicalRevision = await nextStockTransferRevision(tx, companyId, Number(transfer.id));
  const deltas: Decimal[] = [];

  for (const item of scopedItems) {
    const { quantity, rate, storedValue } = transferItemAmounts(item);
    // Undo the transfer's exact historical effect. Reconstructing the
    // destination issue from its blended current average can restore the
    // right quantity while leaving the wrong asset value behind.
    const reversed = await reverseTransferLegExactTx(tx, {
      companyId,
      sourceLocationId: item.sourceLocationId,
      destinationLocationId,
      stockItemId: item.stockItemId,
      quantity,
      value: storedValue,
      sourceVoucherType: "stock_transfer_delete_reverse",
      sourceVoucherId: lockedVoucher.id,
    });
    deltas.push(reversed.sourceDelta, reversed.destinationDelta);

    await journalStockTransferLeg(tx, {
      companyId,
      transferId: Number(transfer.id),
      revision: canonicalRevision,
      phase: "reverse",
      fromLocationId: destinationLocationId,
      toLocationId: item.sourceLocationId,
      leg: { stockItemId: item.stockItemId, quantity, rate, lineId: item.row.id },
    });
  }

  await postTransferResidualTx(tx, {
    companyId,
    transferId: Number(transfer.id),
    date: await reversalDate(tx, companyId),
    reference: lockedVoucher.voucherNumber,
    deltas,
  });
  return transferItems.length > 0;
}

async function retireTransfer(
  tx: DbTransaction,
  companyId: number,
  lockedVoucher: typeof vouchers.$inferSelect,
  transfer: typeof stockTransferVouchers.$inferSelect | undefined
) {
  let reversedInventory = false;
  if (transfer) {
    const transferItems = sortStockTransferDeletionItems(
      await tx.select().from(stockTransferItems).where(eq(stockTransferItems.transferId, transfer.id)).for("update")
    );

    if (
      shouldReverseStockTransferOnDelete({
        inventoryApplied: transfer.inventoryApplied,
        optional: lockedVoucher.optional,
      })
    ) {
      reversedInventory = await reverseAppliedTransfer(tx, companyId, lockedVoucher, transfer, transferItems);
    }

    // Unapplied optional transfers are drafts: soft-delete the voucher but
    // retain their transfer header and line snapshots. Immutable revisions,
    // approval batches, and audit history may refer to this transfer ID with
    // RESTRICT foreign keys. Physically deleting it fails even though no
    // inventory reversal is needed. The parent voucher's deletedAt hides the
    // draft from active voucher/stock reports.
    if (
      shouldReverseStockTransferOnDelete({
        inventoryApplied: transfer.inventoryApplied,
        optional: lockedVoucher.optional,
      })
    ) {
      await tx.delete(stockTransferItems).where(eq(stockTransferItems.transferId, transfer.id));
      await tx.delete(stockTransferVouchers).where(eq(stockTransferVouchers.id, transfer.id));
    }
  }
  return reversedInventory;
}

async function removeTransferLinks(tx: DbTransaction, voucherId: number) {
  const linkedTransfers = await tx
    .select()
    .from(interCompanyTransfers)
    .where(or(eq(interCompanyTransfers.fromVoucherId, voucherId), eq(interCompanyTransfers.toVoucherId, voucherId)));
  for (const linked of linkedTransfers) {
    const otherVoucherId = linked.fromVoucherId === voucherId ? linked.toVoucherId : linked.fromVoucherId;
    await tx.delete(interCompanyTransfers).where(eq(interCompanyTransfers.id, linked.id));
    if (otherVoucherId && otherVoucherId !== voucherId) {
      await softDeleteVoucherTx(tx, otherVoucherId);
    }
  }

  await tx
    .delete(intercompanyPaymentRequests)
    .where(
      and(eq(intercompanyPaymentRequests.fromVoucherId, voucherId), eq(intercompanyPaymentRequests.status, "pending"))
    );
}

async function deleteTransferTx(
  tx: DbTransaction,
  input: Parameters<typeof deleteStockTransferVoucher>[0],
  companyId: number,
  voucherId: number
): Promise<StockTransferDeletionResult> {
  const [lockedVoucher] = await tx.select().from(vouchers).where(eq(vouchers.id, voucherId)).for("update");

  if (!lockedVoucher) {
    throw new StockTransferDeletionError("VOUCHER_NOT_FOUND", "Voucher not found", 404);
  }
  if (lockedVoucher.companyId !== companyId) {
    throw new StockTransferDeletionError(
      "VOUCHER_COMPANY_MISMATCH",
      "Access denied: Voucher belongs to a different company",
      403
    );
  }
  if (!isStockTransferVoucherType(lockedVoucher.voucherType)) {
    throw new StockTransferDeletionError("NOT_STOCK_TRANSFER", "Voucher is not a stock transfer", 400);
  }
  const blockedVoucherReason = voucherMutationBlockReason(lockedVoucher);
  if (blockedVoucherReason) {
    throw new StockTransferDeletionError("MIGRATED_VOUCHER_READONLY", blockedVoucherReason, 403);
  }

  const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));

  if (lockedVoucher.deletedAt) {
    return {
      handled: true,
      replayed: true,
      voucher: lockedVoucher,
      entries,
      reversedInventory: false,
      transferId: null,
    };
  }

  const [transfer] = await tx
    .select()
    .from(stockTransferVouchers)
    .where(eq(stockTransferVouchers.voucherId, voucherId))
    .for("update");

  const reversedInventory = await retireTransfer(tx, companyId, lockedVoucher, transfer);

  if (!lockedVoucher.optional) {
    await applyEmployeeBalanceDeltasTx({
      tx,
      companyId,
      entries,
      direction: "reverse",
      missingEmployeeBehavior: "skip",
    });
  }

  await removeTransferLinks(tx, voucherId);
  const [deletedVoucher] = await tx
    .update(vouchers)
    .set({ deletedAt: new Date() })
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .returning();

  await input.audit?.(tx, { voucher: deletedVoucher ?? lockedVoucher, entries });

  return {
    handled: true,
    replayed: false,
    voucher: deletedVoucher ?? lockedVoucher,
    entries,
    reversedInventory,
    transferId: transfer?.id ?? null,
  };
}
