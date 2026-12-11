// Extracted from ./restore.ts
import { db } from "../../../db";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { writeAuditEvent } from "../../../services/audit";
import { vouchers, voucherEntries } from "@shared/schema";
import { eq, and, isNotNull } from "drizzle-orm";
import { syncPurchaseOrderGitForVoucherTx } from "../../../services/accounting/perpetualInventory/stockReceipts";
import { syncStockAdjustmentInventoryTx } from "../../../services/accounting/perpetualInventory/stockAdjustments";
import { syncFactoryInvoiceForChargeVoucherTx } from "../../../services/accounting/perpetualInventory/factoryInvoice";
import {
  isUnrestorableStockDocumentTx,
  STOCK_DOCUMENT_NOT_RESTORABLE,
  STOCK_DOCUMENT_NOT_RESTORABLE_MESSAGE,
} from "../../../services/inventory/voucher-stock-reversal/voucherStockReversal";
import {
  isRetiredVoucherNumber,
  RETIRED_VOUCHER_NOT_RESTORABLE,
  RETIRED_VOUCHER_NOT_RESTORABLE_MESSAGE,
} from "../../../services/accounting/voucher-retirement/voucherRetirement";
import type { Request, Response } from "express";
import { PRIVILEGED_ROLES } from "../../../lib/privilegedRoles";
import { apiError } from "@shared/i18n/serverMessages";

/**
 * Wave 9 (ledger safety): restoring a voucher puts it back into every balance,
 * so it is an Admin/Owner action (Developer passes, as with requireRole). The
 * other item types keep the route-level non-POS rule.
 */
const VOUCHER_RESTORE_ROLES = new Set<string>(PRIVILEGED_ROLES);

export async function restoreDeletedVoucher(
  req: Request,
  res: Response,
  itemId: number,
  companyId: number,
  type: "voucher"
) {
  if (!VOUCHER_RESTORE_ROLES.has(req.user?.role ?? "")) {
    return { done: true as const, value: res.status(403).json(apiError("ROLE_FORBIDDEN")) };
  }
  const [voucher] = await db
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, itemId), eq(vouchers.companyId, companyId), isNotNull(vouchers.deletedAt)));
  if (!voucher) {
    return { done: true as const, value: res.status(404).json({ message: `${type} not found in Deleted Items` }) };
  }
  // Wave 16 (A): a voucher the system retired when its source posted a
  // replacement is not restorable: the replacement is live.
  if (isRetiredVoucherNumber(voucher.voucherNumber)) {
    return {
      done: true as const,
      value: res
        .status(409)
        .json({ code: RETIRED_VOUCHER_NOT_RESTORABLE, message: RETIRED_VOUCHER_NOT_RESTORABLE_MESSAGE }),
    };
  }
  const blockedVoucherReason = voucherMutationBlockReason(voucher);
  if (blockedVoucherReason) {
    return { done: true as const, value: res.status(403).json({ message: blockedVoucherReason }) };
  }
  // The closed-period trigger refuses clearing deleted_at on a voucher
  // dated inside closed books; that error rolls this back and answers 409.
  let notRestorable = false;
  await db.transaction(async (tx) => {
    // Wave 15 (C2): a stock document whose delete reversed and removed
    // its stock lines is not restorable (voucherStockReversal.ts).
    if (await isUnrestorableStockDocumentTx(tx, companyId, voucher)) {
      notRestorable = true;
      return;
    }
    await tx
      .update(vouchers)
      .set({ deletedAt: null })
      .where(and(eq(vouchers.id, itemId), eq(vouchers.companyId, companyId)));
    // Perpetual inventory (wave 8.2): a restored PO voucher is in transit again.
    await syncPurchaseOrderGitForVoucherTx(tx, companyId, itemId);
    // Perpetual inventory (wave 8.3): a restored stock adjustment carries its inventory line again.
    await syncStockAdjustmentInventoryTx(tx, companyId, itemId);
    // Perpetual inventory (wave 8.4): an order whose charge this voucher carries re-syncs its invoice journal.
    await syncFactoryInvoiceForChargeVoucherTx(tx, companyId, itemId);
    const entries = await tx
      .select({
        ledgerAccountId: voucherEntries.ledgerAccountId,
        bankAccountId: voucherEntries.bankAccountId,
        supplierId: voucherEntries.supplierId,
        customerId: voucherEntries.customerId,
        employeeId: voucherEntries.employeeId,
        debitAmount: voucherEntries.debitAmount,
        creditAmount: voucherEntries.creditAmount,
      })
      .from(voucherEntries)
      .where(eq(voucherEntries.voucherId, itemId));
    await writeAuditEvent(
      {
        userId: req.session.userId ?? "unknown",
        username: req.session.username || "unknown",
        companyId,
        action: "restore",
        tableName: "vouchers",
        recordId: itemId,
        recordIdentifier: voucher.voucherNumber,
        changes: {
          deletedAt: { old: voucher.deletedAt, new: null },
          voucherType: { new: voucher.voucherType },
          date: { new: voucher.voucherDate },
          amount: { new: voucher.totalAmount },
          entries: { new: entries },
        },
      },
      tx
    );
  });
  if (notRestorable) {
    return {
      done: true as const,
      value: res
        .status(409)
        .json({ code: STOCK_DOCUMENT_NOT_RESTORABLE, message: STOCK_DOCUMENT_NOT_RESTORABLE_MESSAGE }),
    };
  }
  return { done: false as const };
}
