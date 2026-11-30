import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import {
  accountingPostingRequests, retailStockMovements, retailStockOperations, voucherEntries, vouchers,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { normalizeVoucherEntryAmounts } from "../accounting/currencyAmounts";
import { assertVoucherEditableTx, recordVoucherEditAuditTx } from "../accounting/voucherCorrection";
import { retireVouchersTx } from "../accounting/voucherRetirement";
import { writeAuditEvent } from "../audit";
import { savedRetailSupplierPurchaseItems } from "./retailSupplierPurchaseHistory";

export function checkRetailPurchaseRemoval(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("Original Retail invoice correction refused: " + message);
}
const check: typeof checkRetailPurchaseRemoval = checkRetailPurchaseRemoval;
const money = (value: unknown) => new Decimal(String(value ?? 0));
const cents = (value: Decimal) => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

export interface RetailPurchaseRemoval {
  companyId: number;
  operationId: number;
  originalVoucherId: number;
  variantId: number;
  barcode: string;
  movementId: number;
  quantity: number;
  locationId: number;
  supplierId: number;
  inventoryAccountId: number;
  invoiceReference: string;
  currency: string;
  exchangeRate: string;
  amount: string;
  baseAmount: string;
}
type Actor = { userId: string; username?: string | null };
type Entry = typeof voucherEntries.$inferSelect;

/** Validate both native and base amounts; do not accept unrelated posting targets. */
function matchesSide(entry: Entry, side: "debit" | "credit", native: Decimal, base: Decimal, currency: string) {
  const dr = side === "debit";
  return entry.transactionCurrency === currency
    && money(dr ? entry.transactionDebitAmount : entry.transactionCreditAmount).eq(native)
    && money(dr ? entry.transactionCreditAmount : entry.transactionDebitAmount).isZero()
    && money(dr ? entry.baseDebitAmount : entry.baseCreditAmount).eq(base)
    && money(dr ? entry.baseCreditAmount : entry.baseDebitAmount).isZero()
    && money(dr ? entry.debitAmount : entry.creditAmount).eq(cents(base))
    && money(dr ? entry.creditAmount : entry.debitAmount).isZero()
    && entry.bankAccountId == null && entry.customerId == null && entry.employeeId == null;
}

/**
 * Revise only the source receipt and its balanced, open-period voucher. Stock
 * removal is the caller's responsibility, in this same transaction. For a
 * legacy deletion, stock is already gone: retire the exact offsetting journal
 * instead of removing stock a second time.
 */
export async function reviseRetailPurchaseForRemovedItemTx(
  tx: DbTransaction,
  plan: RetailPurchaseRemoval,
  deletionOperationId: number,
  actor: Actor,
  legacyVoucherId?: number
) {
  const { companyId, operationId, originalVoucherId, variantId } = plan;
  const [receipt] = await tx.select().from(retailStockOperations).where(and(
    eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId),
    eq(retailStockOperations.operationType, "supplier_purchase"),
  )).for("update");
  check(receipt, "original receipt not found");
  const data = receipt.metadata;
  check(Number(data.voucherId) === originalVoucherId && Number(data.supplierId) === plan.supplierId
    && Number(data.locationId) === plan.locationId && String(data.invoiceReference) === plan.invoiceReference
    && data.currency === plan.currency && money(data.exchangeRate).eq(plan.exchangeRate),
    "receipt identity changed");
  const items = savedRetailSupplierPurchaseItems(data);
  const selected = items.filter(item => item.variantId === variantId);
  const item = selected[0];
  check(selected.length === 1 && item.barcode === plan.barcode && item.quantity === plan.quantity
    && typeof item.unitCost === "string", "receipt line changed");
  const native = money(plan.amount), base = money(plan.baseAmount), rate = money(plan.exchangeRate);
  const oldNative = money(data.purchaseTotal), oldBase = money(data.baseTotal);
  check(rate.isFinite() && rate.gt(0) && native.isFinite() && native.gte(0)
    && native.eq(money(item.unitCost).times(item.quantity)) && native.div(rate).eq(base)
    && native.eq(cents(native)) && base.eq(cents(base))
    && items.every(row => typeof row.unitCost === "string")
    && items.reduce((sum, row) => sum.plus(money(row.unitCost).times(row.quantity)), money(0)).eq(oldNative)
    && oldNative.div(rate).toDecimalPlaces(6).eq(oldBase), "receipt costs do not reconcile");
  const nextNative = oldNative.minus(native);
  // A wholly voided or zero-total invoice needs a separate source-owned void workflow.
  check(nextNative.gt(0), "the remaining invoice total must stay positive; use an invoice void for the final paid line");

  const [movement] = await tx.select().from(retailStockMovements).where(and(
    eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.id, plan.movementId),
    eq(retailStockMovements.variantId, variantId),
  )).for("update");
  check(movement && movement.referenceType === "supplier_purchase" && movement.movementType === "receive"
    && movement.referenceId === String(operationId) && movement.locationId === plan.locationId
    && movement.eventKey === `supplier-purchase:${operationId}:${item.rowNumber}`
    && money(movement.quantityBefore).isZero() && money(movement.quantityDelta).eq(item.quantity)
    && money(movement.quantityAfter).eq(item.quantity) && movement.metadata.barcode === item.barcode
    && !movement.metadata.removedFromPurchaseByOperationId
    && Number(movement.metadata.supplierId) === plan.supplierId
    && movement.metadata.invoiceCurrency === plan.currency
    && money(movement.metadata.invoiceUnitCost).eq(item.unitCost)
    && money(movement.metadata.unitCostBase).eq(money(item.unitCost).div(rate).toDecimalPlaces(6)),
    "original stock receipt movement changed");

  const context = await assertVoucherEditableTx(tx, originalVoucherId, { companyId });
  const original = context.voucher;
  check(original.postedByEngine && !original.optional && original.sourceModule === "Retail"
    && original.voucherNumber === `RETAIL-SUP-${operationId}`
    && original.locationId === plan.locationId && original.currency === plan.currency
    && money(original.exchangeRate).eq(rate) && money(original.totalAmount).eq(cents(oldBase)),
    "original purchase voucher changed");
  const entries = await tx.select().from(voucherEntries).where(and(
    eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, originalVoucherId),
  )).for("update");
  const inventory = entries.find(row => row.ledgerAccountId === plan.inventoryAccountId && row.supplierId == null);
  const supplier = entries.find(row => row.supplierId === plan.supplierId && row.ledgerAccountId == null);
  check(entries.length === 2 && inventory && supplier
    && matchesSide(inventory, "debit", oldNative, oldBase, plan.currency)
    && matchesSide(supplier, "credit", oldNative, oldBase, plan.currency),
    "original inventory and supplier entries do not reconcile");
  const [source] = await tx.select().from(accountingPostingRequests).where(and(
    eq(accountingPostingRequests.companyId, companyId),
    eq(accountingPostingRequests.voucherId, originalVoucherId),
    eq(accountingPostingRequests.sourceType, "retail-supplier-purchase"),
    eq(accountingPostingRequests.sourceId, String(operationId)),
  ));
  check(source, "original accounting identity is missing");

  if (legacyVoucherId !== undefined) {
    const legacy = (await assertVoucherEditableTx(tx, legacyVoucherId, { companyId, purpose: "delete" })).voucher;
    check(legacy.postedByEngine && !legacy.optional && !legacy.reversalOfVoucherId && legacy.sourceModule === "Retail"
      && legacy.voucherNumber === `RETAIL-SUP-DEL-${deletionOperationId}`
      && legacy.currency === plan.currency && legacy.locationId === plan.locationId
      && money(legacy.exchangeRate).eq(rate) && money(legacy.totalAmount).eq(cents(base)),
      "legacy supplier credit voucher changed");
    // Do not fold a later-period credit into a prior-period invoice automatically.
    check(legacy.voucherDate === original.voucherDate, "legacy credit and original invoice have different accounting dates");
    const [marker] = await tx.select().from(accountingPostingRequests).where(and(
      eq(accountingPostingRequests.companyId, companyId), eq(accountingPostingRequests.voucherId, legacyVoucherId),
      eq(accountingPostingRequests.sourceType, "retail-supplier-item-delete"),
      eq(accountingPostingRequests.sourceId, String(plan.movementId)),
      eq(accountingPostingRequests.idempotencyKey, `supplier-item-delete:${plan.movementId}`),
    ));
    check(marker, "legacy credit has no matching posting identity");
    const lines = await tx.select().from(voucherEntries).where(and(
      eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, legacyVoucherId),
    )).for("update");
    const credit = lines.find(row => row.ledgerAccountId === plan.inventoryAccountId && row.supplierId == null);
    const debit = lines.find(row => row.supplierId === plan.supplierId && row.ledgerAccountId == null);
    check(lines.length === 2 && credit && debit
      && matchesSide(credit, "credit", native, base, plan.currency)
      && matchesSide(debit, "debit", native, base, plan.currency), "legacy credit contains other accounting effects");
  }

  const amounts = { transactionCurrency: plan.currency, baseCurrency: "USD", historicalRate: plan.exchangeRate };
  const debit = normalizeVoucherEntryAmounts({
    ...amounts, transactionDebitAmount: nextNative.toFixed(6), transactionCreditAmount: "0",
  });
  const credit = normalizeVoucherEntryAmounts({
    ...amounts, transactionDebitAmount: "0", transactionCreditAmount: nextNative.toFixed(6),
  });
  check(money(debit.baseDebitAmount).eq(oldBase.minus(base))
    && cents(oldBase).minus(cents(money(debit.baseDebitAmount))).eq(cents(base)),
    "remaining invoice does not reconcile to the removed line");
  if (!native.isZero()) {
    await tx.update(voucherEntries).set(debit).where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.id, inventory.id)));
    await tx.update(voucherEntries).set(credit).where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.id, supplier.id)));
    await tx.update(vouchers).set({ totalAmount: debit.debitAmount }).where(and(
      eq(vouchers.companyId, companyId), eq(vouchers.id, originalVoucherId),
    ));
  }

  check(Array.isArray(data.items), "receipt line array missing");
  const rawItem = data.items.find((line: unknown) => !!line && typeof line === "object"
    && Number((line as Record<string, unknown>).variantId) === variantId);
  check(rawItem, "original receipt line missing");
  const nextItems = data.items.filter((line: unknown) => line !== rawItem);
  const remaining = items.filter(row => row.variantId !== variantId);
  const priorRemoved = data.removedItems ?? [];
  check(Array.isArray(priorRemoved), "invalid removed-item history");
  await tx.update(retailStockOperations).set({ metadata: {
    ...data, items: nextItems, removedItems: [...priorRemoved, rawItem],
    purchaseTotal: nextNative.toFixed(6), baseTotal: debit.baseDebitAmount,
    variantCount: new Set(remaining.map(row => row.variantId)).size,
    unitsReceived: remaining.reduce((sum, row) => sum + row.quantity, 0),
  } }).where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)));
  // Keep the original receive movement immutable in quantity/date. The explicit
  // marker links it to the deletion operation for receipt-history reconciliation.
  await tx.update(retailStockMovements).set({ metadata: {
    ...movement.metadata, removedFromPurchaseByOperationId: deletionOperationId,
  } }).where(and(eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.id, movement.id)));

  const reason = "Remove item from original Retail supplier invoice";
  await recordVoucherEditAuditTx(tx, {
    voucherId: originalVoucherId, before: context.before,
    actor: { userId: actor.userId, username: actor.username ?? undefined, companyId },
    reason, extra: { removedRetailPurchaseItem: { old: rawItem, new: null },
      supplierItemDeletionOperationId: { new: deletionOperationId } },
  });
  await writeAuditEvent({
    userId: actor.userId, username: actor.username ?? undefined, companyId,
    action: "update", tableName: "retail_stock_operations", recordId: operationId,
    recordIdentifier: plan.invoiceReference, reason,
    changes: { removedItem: { old: rawItem, new: null }, purchaseTotal: { old: data.purchaseTotal, new: nextNative.toFixed(6) },
      voucherId: { new: originalVoucherId }, deletionOperationId: { new: deletionOperationId },
      legacyVoucherId: { new: legacyVoucherId ?? null } },
  }, tx);
  if (legacyVoucherId !== undefined) {
    const retired = await retireVouchersTx(tx, {
      companyId, voucherIds: [legacyVoucherId],
      actor: { userId: actor.userId, username: actor.username ?? actor.userId },
      reason: "Supplier item deletion consolidated into original Retail invoice",
      metadata: { originalVoucherId, deletionOperationId, variantId },
    });
    check(retired.length === 1, "legacy credit could not be retired");
  }
  return { voucherId: originalVoucherId, purchaseTotal: nextNative.toFixed(6), baseTotal: debit.baseDebitAmount };
}
