import { and, eq, isNull, sql } from "drizzle-orm";
import {
  retailStockMovements,
  retailStockOperations,
  voucherEntries,
  vouchers,
  type VoucherEntry,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { recordVoucherEditAuditTx } from "../../accounting/voucherCorrection";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import { writeAuditEvent } from "../../audit";
import {
  retireZeroValuePurchaseVoucherTx,
  repostZeroValuePurchaseTx,
  type ZeroValuePurchasePosting,
} from "./retailZeroValuePurchasePosting";
import { check, id } from "./retailPurchaseCorrectionGuards";
import { verifyRetailPurchaseStockProvenance } from "./retailPurchaseStockProvenance";
import {
  loadCorrectionStockTx,
  loadSupplierReceiptTx,
  receiptCosts,
  loadOriginalVoucherTx,
  verifyOriginalEntriesTx,
  type CorrectionInput,
  type ReceiptCosts,
  type SupplierReceipt,
} from "./retailSupplierPurchaseOriginalEvidence";
import {
  assertInventoryAccountsTx,
  assertPostingSourceTx,
  correctedTotals,
  verifyLegacyJournalsTx,
} from "./retailSupplierPurchaseLegacyJournals";

export { verifyRetailPurchaseStockProvenance };

type Movement = typeof retailStockMovements.$inferSelect;

/**
 * Correct a supplier-imported item's purchase cost in the original receipt and
 * voucher. Never create another product stock journal for this correction.
 * Legacy cost-only journals can be retired only when they exactly explain the
 * difference between the original receipt cost and the current stock value.
 * Caller owns the transaction and the product edit; stock quantities are unchanged.
 */
export async function correctRetailSupplierPurchaseCostTx(tx: DbTransaction, input: CorrectionInput): Promise<boolean> {
  const { companyId, productId, variantId } = input;
  const description = `Retail product stock · product ${productId} · variant ${variantId}`;
  const legacy = await tx
    .select()
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.description, description),
        isNull(vouchers.deletedAt),
        sql`${vouchers.voucherNumber} LIKE 'RETAIL-STK-PRODUCT-%'`
      )
    )
    .orderBy(vouchers.id)
    .for("update");
  if (!input.costChanged && !legacy.length) return false;
  const target = await loadCorrectionStockTx(tx, input, legacy.length);
  if (!target) return false;
  const { stocks, movement, quantity } = target;
  const receipt = await loadSupplierReceiptTx(tx, companyId, variantId, target);
  const costs = receiptCosts(receipt, movement);
  const voucher = await loadOriginalVoucherTx(tx, companyId, receipt, costs, movement);
  const { originalId, original } = voucher;
  const { inventory, supplier } = await verifyOriginalEntriesTx(
    tx,
    companyId,
    { originalId, supplierId: id(receipt.data.supplierId), currency: costs.currency },
    original,
    voucher.posted
  );
  await assertPostingSourceTx(tx, companyId, originalId, receipt.operationId);
  await assertInventoryAccountsTx(tx, companyId, stocks, inventory);
  const { legacyIds, legacyDelta } = await verifyLegacyJournalsTx(
    tx,
    companyId,
    legacy,
    input.expectedLegacyVoucherIds,
    inventory
  );
  const corrected = correctedTotals(costs, { stocks, quantity }, legacyDelta, input.newUnitCost);
  const posting = await applyCorrectedVoucherTx(tx, input, { receipt, costs, voucher, inventory, supplier }, corrected);
  await updateReceiptMetadataTx(tx, input, { receipt, movement, posting, corrected });
  await recordCorrectionAuditsTx(tx, input, { receipt, costs, voucher, posting, corrected, legacyIds });
  return true;
}

type OriginalVoucher = Awaited<ReturnType<typeof loadOriginalVoucherTx>>;
type CorrectedTotals = ReturnType<typeof correctedTotals>;
type CorrectedPosting = { voucherId: number; zeroValuePosting: ZeroValuePurchasePosting | null };

/** Reprices the original voucher in place, reposts a zero-value receipt, or retires it when the new total is zero. */
async function applyCorrectedVoucherTx(
  tx: DbTransaction,
  input: CorrectionInput,
  evidence: {
    receipt: SupplierReceipt;
    costs: ReceiptCosts;
    voucher: OriginalVoucher;
    inventory: VoucherEntry;
    supplier: VoucherEntry;
  },
  { debit, credit, newNativeTotal }: CorrectedTotals
): Promise<CorrectedPosting> {
  const { companyId } = input;
  const { operationId } = evidence.receipt;
  const { originalId, zeroPosting, original } = evidence.voucher;
  const { inventory, supplier } = evidence;
  let voucherId = originalId;
  let zeroValuePosting = zeroPosting;
  if (debit && credit) {
    if (zeroPosting) {
      voucherId = await repostZeroValuePurchaseTx(tx, {
        companyId,
        operationId,
        original,
        inventory,
        supplier,
        nativeTotal: newNativeTotal,
        actor: input.actor,
      });
      zeroValuePosting = null;
    } else {
      await tx
        .update(voucherEntries)
        .set(debit)
        .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.id, inventory.id)));
      await tx
        .update(voucherEntries)
        .set(credit)
        .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.id, supplier.id)));
      await tx
        .update(vouchers)
        .set({ totalAmount: debit.debitAmount })
        .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, originalId)));
    }
  } else if (!zeroPosting) {
    zeroValuePosting = await retireZeroValuePurchaseVoucherTx(
      tx,
      companyId,
      operationId,
      originalId,
      evidence.costs.oldNativeTotal,
      evidence.costs.oldBaseTotal,
      input.actor
    );
  }
  return { voucherId, zeroValuePosting };
}

/** Rewrites the receipt operation and its stock movement with the corrected unit cost. */
async function updateReceiptMetadataTx(
  tx: DbTransaction,
  { companyId, variantId }: CorrectionInput,
  ctx: { receipt: SupplierReceipt; movement: Movement; posting: CorrectedPosting; corrected: CorrectedTotals }
): Promise<void> {
  const { data, operationId } = ctx.receipt;
  const { movement } = ctx;
  const { voucherId, zeroValuePosting } = ctx.posting;
  const { newNativeUnit, newNativeTotal, newBaseTotal, newCost } = ctx.corrected;
  check(Array.isArray(data.items), "supplier receipt items missing");
  const nextItems = data.items.map((line: unknown) => {
    check(!!line && typeof line === "object", "invalid receipt line");
    const row = line as Record<string, unknown>;
    return id(row.variantId) === variantId ? { ...row, unitCost: newNativeUnit.toFixed(4) } : row;
  });
  await tx
    .update(retailStockOperations)
    .set({
      metadata: {
        ...data,
        items: nextItems,
        voucherId,
        zeroValuePosting,
        purchaseTotal: newNativeTotal.toFixed(6),
        baseTotal: newBaseTotal,
      },
    })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)));
  await tx
    .update(retailStockMovements)
    .set({
      metadata: {
        ...movement.metadata,
        invoiceUnitCost: newNativeUnit.toFixed(4),
        unitCostBase: newCost.toFixed(6),
        originalInvoiceUnitCost: movement.metadata.originalInvoiceUnitCost ?? movement.metadata.invoiceUnitCost,
      },
    })
    .where(and(eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.id, movement.id)));
}

/** Audits the voucher edit and the receipt correction, then retires the superseded legacy journals. */
async function recordCorrectionAuditsTx(
  tx: DbTransaction,
  input: CorrectionInput,
  ctx: {
    receipt: SupplierReceipt;
    costs: ReceiptCosts;
    voucher: OriginalVoucher;
    posting: CorrectedPosting;
    corrected: CorrectedTotals;
    legacyIds: number[];
  }
): Promise<void> {
  const { companyId, variantId } = input;
  const { operationId, data, item } = ctx.receipt;
  const { originalId, zeroPosting, context } = ctx.voucher;
  const { voucherId, zeroValuePosting } = ctx.posting;
  const { debit, credit, newNativeUnit } = ctx.corrected;
  const { legacyIds } = ctx;
  if (context && debit && credit)
    await recordVoucherEditAuditTx(tx, {
      voucherId: originalId,
      before: context.before,
      actor: { userId: input.actor.userId, username: input.actor.username ?? undefined, companyId },
      reason: "Correct original Retail supplier purchase unit cost",
      extra: { retailPurchaseItem: { old: item, new: { ...item, unitCost: newNativeUnit.toFixed(4) } } },
    });
  await writeAuditEvent(
    {
      userId: input.actor.userId,
      username: input.actor.username ?? undefined,
      companyId,
      action: "update",
      tableName: "retail_stock_operations",
      recordId: operationId,
      recordIdentifier: String(data.invoiceReference),
      reason: "Original purchase cost correction",
      changes: {
        unitCost: { old: ctx.costs.oldUnit.toFixed(4), new: newNativeUnit.toFixed(4) },
        variantId: { new: variantId },
        voucherId: { old: originalId, new: voucherId },
        zeroValuePosting: { old: zeroPosting, new: zeroValuePosting },
        legacyVoucherIds: { new: legacyIds },
      },
    },
    tx
  );
  if (legacyIds.length) {
    const retired = await retireVouchersTx(tx, {
      companyId,
      voucherIds: legacyIds,
      actor: { userId: input.actor.userId, username: input.actor.username ?? input.actor.userId },
      reason: "Superseded by audited correction of the original Retail supplier purchase",
      metadata: { originalVoucherId: originalId, variantId },
    });
    check(retired.length === legacyIds.length, "not every superseded journal could be retired");
  }
}
