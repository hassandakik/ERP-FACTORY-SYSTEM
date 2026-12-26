import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import {
  accountingPostingRequests,
  retailStockMovements,
  retailStockOperations,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { restateVoucherEntryAmountsTx } from "../accounting/replaceVoucherEntriesTx";
import type { DbTransaction } from "../../db";
import { normalizeVoucherEntryAmounts } from "../accounting/currencyAmounts";
import { assertVoucherEditableTx, recordVoucherEditAuditTx } from "../accounting/voucherCorrection";
import { retireVouchersTx } from "../accounting/voucher-retirement/voucherRetirement";
import { writeAuditEvent } from "../audit";

import { check, money, cents, lockRemovalReceipt, type RetailPurchaseRemoval } from "./retailRemovalReceipt";
export type { RetailPurchaseRemoval } from "./retailRemovalReceipt";
type Actor = { userId: string; username?: string | null };
type Entry = typeof voucherEntries.$inferSelect;
/** Validate both native and base amounts; do not accept unrelated posting targets. */
function matchesSide(entry: Entry, side: "debit" | "credit", native: Decimal, base: Decimal, currency: string) {
  const dr = side === "debit";
  const resolveEntryTransactionCurrencyCurrency = () =>
    entry.transactionCurrency === currency &&
    money(dr ? entry.transactionDebitAmount : entry.transactionCreditAmount).eq(native) &&
    money(dr ? entry.transactionCreditAmount : entry.transactionDebitAmount).isZero() &&
    money(dr ? entry.baseDebitAmount : entry.baseCreditAmount).eq(base);
  return (
    resolveEntryTransactionCurrencyCurrency() &&
    money(dr ? entry.baseCreditAmount : entry.baseDebitAmount).isZero() &&
    money(dr ? entry.debitAmount : entry.creditAmount).eq(cents(base)) &&
    money(dr ? entry.creditAmount : entry.debitAmount).isZero() &&
    entry.bankAccountId == null &&
    entry.customerId == null &&
    entry.employeeId == null &&
    entry.fixedAssetId == null &&
    entry.factorySupplierId == null
  );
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

  const { data, items, native, base, rate, oldNative, oldBase, nextNative, movement } = await lockRemovalReceipt(
    tx,
    plan
  );
  const context = await assertVoucherEditableTx(tx, originalVoucherId, { companyId });
  const original = context.voucher;

  function checkOriginal() {
    check(
      original.postedByEngine &&
        !original.optional &&
        original.sourceModule === "Retail" &&
        original.voucherNumber === `RETAIL-SUP-${operationId}` &&
        original.locationId === plan.locationId &&
        original.currency === plan.currency &&
        money(original.exchangeRate).eq(rate) &&
        money(original.totalAmount).eq(cents(oldBase)),
      "original purchase voucher changed"
    );
  }
  checkOriginal();
  const { inventory, supplier } = await lockPurchasePosting(tx, plan, oldNative, oldBase);

  if (legacyVoucherId !== undefined) {
    await verifyLegacyCredit(tx, plan, legacyVoucherId, deletionOperationId, { rate, native, base, original });
  }
  const amounts = { transactionCurrency: plan.currency, baseCurrency: "USD", historicalRate: plan.exchangeRate };
  const debit = normalizeVoucherEntryAmounts({
    ...amounts,
    transactionDebitAmount: nextNative.toFixed(6),
    transactionCreditAmount: "0",
  });
  const credit = normalizeVoucherEntryAmounts({
    ...amounts,
    transactionDebitAmount: "0",
    transactionCreditAmount: nextNative.toFixed(6),
  });
  check(
    money(debit.baseDebitAmount).eq(oldBase.minus(base)) &&
      cents(oldBase)
        .minus(cents(money(debit.baseDebitAmount)))
        .eq(cents(base)),
    "remaining invoice does not reconcile to the removed line"
  );
  if (!native.isZero()) {
    await restateVoucherEntryAmountsTx(tx, { voucherId: originalVoucherId, entryId: inventory.id, amounts: debit });
    await restateVoucherEntryAmountsTx(tx, { voucherId: originalVoucherId, entryId: supplier.id, amounts: credit });
    await tx
      .update(vouchers)
      .set({ totalAmount: debit.debitAmount })
      .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, originalVoucherId)));
  }

  check(Array.isArray(data.items), "receipt line array missing");
  const rawItem = data.items.find(
    (line: unknown) =>
      !!line && typeof line === "object" && Number((line as Record<string, unknown>).variantId) === variantId
  );
  check(rawItem, "original receipt line missing");
  const nextItems = data.items.filter((line: unknown) => line !== rawItem);
  const remaining = items.filter((row) => row.variantId !== variantId);
  const priorRemoved = data.removedItems ?? [];
  check(Array.isArray(priorRemoved), "invalid removed-item history");
  await tx
    .update(retailStockOperations)
    .set({
      metadata: {
        ...data,
        items: nextItems,
        removedItems: [...priorRemoved, rawItem],
        purchaseTotal: nextNative.toFixed(6),
        baseTotal: debit.baseDebitAmount,
        variantCount: new Set(remaining.map((row) => row.variantId)).size,
        unitsReceived: remaining.reduce((sum, row) => sum + row.quantity, 0),
      },
    })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)));
  // Keep the original receive movement immutable in quantity/date. The explicit
  // marker links it to the deletion operation for receipt-history reconciliation.
  await tx
    .update(retailStockMovements)
    .set({
      metadata: {
        ...movement.metadata,
        removedFromPurchaseByOperationId: deletionOperationId,
      },
    })
    .where(and(eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.id, movement.id)));

  const reason = "Remove item from original Retail supplier invoice";
  await recordVoucherEditAuditTx(tx, {
    voucherId: originalVoucherId,
    before: context.before,
    actor: { userId: actor.userId, username: actor.username ?? undefined, companyId },
    reason,
    extra: {
      removedRetailPurchaseItem: { old: rawItem, new: null },
      supplierItemDeletionOperationId: { new: deletionOperationId },
    },
  });
  await writeAuditEvent(
    {
      userId: actor.userId,
      username: actor.username ?? undefined,
      companyId,
      action: "update",
      tableName: "retail_stock_operations",
      recordId: operationId,
      recordIdentifier: plan.invoiceReference,
      reason,
      changes: {
        removedItem: { old: rawItem, new: null },
        purchaseTotal: { old: data.purchaseTotal, new: nextNative.toFixed(6) },
        voucherId: { new: originalVoucherId },
        deletionOperationId: { new: deletionOperationId },
        legacyVoucherId: { new: legacyVoucherId ?? null },
      },
    },
    tx
  );
  if (legacyVoucherId !== undefined) {
    const retired = await retireVouchersTx(tx, {
      companyId,
      voucherIds: [legacyVoucherId],
      actor: { userId: actor.userId, username: actor.username ?? actor.userId },
      reason: "Supplier item deletion consolidated into original Retail invoice",
      metadata: { originalVoucherId, deletionOperationId, variantId },
    });
    check(retired.length === 1, "legacy credit could not be retired");
  }
  return { voucherId: originalVoucherId, purchaseTotal: nextNative.toFixed(6), baseTotal: debit.baseDebitAmount };
}

async function checkLegacyEntries(
  tx: DbTransaction,
  plan: RetailPurchaseRemoval,
  legacyVoucherId: number,
  native: Decimal,
  base: Decimal
) {
  const { companyId } = plan;
  const lines = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, legacyVoucherId)))
    .for("update");
  const credit = lines.find((row) => row.ledgerAccountId === plan.inventoryAccountId && row.supplierId == null);
  const debit = lines.find((row) => row.supplierId === plan.supplierId && row.ledgerAccountId == null);
  check(
    lines.length === 2 &&
      credit &&
      debit &&
      matchesSide(credit, "credit", native, base, plan.currency) &&
      matchesSide(debit, "debit", native, base, plan.currency),
    "legacy credit contains other accounting effects"
  );
}
async function verifyLegacyCredit(
  tx: DbTransaction,
  plan: RetailPurchaseRemoval,
  legacyVoucherId: number,
  deletionOperationId: number,
  details: {
    rate: Decimal;
    native: Decimal;
    base: Decimal;
    original: Awaited<ReturnType<typeof assertVoucherEditableTx>>["voucher"];
  }
) {
  const { companyId } = plan;
  const { rate, native, base, original } = details;

  const legacy = (await assertVoucherEditableTx(tx, legacyVoucherId, { companyId, purpose: "delete" })).voucher;
  check(
    legacy.postedByEngine &&
      !legacy.optional &&
      !legacy.reversalOfVoucherId &&
      legacy.sourceModule === "Retail" &&
      legacy.voucherNumber === `RETAIL-SUP-DEL-${deletionOperationId}` &&
      legacy.currency === plan.currency &&
      legacy.locationId === plan.locationId &&
      money(legacy.exchangeRate).eq(rate) &&
      money(legacy.totalAmount).eq(cents(base)),
    "legacy supplier credit voucher changed"
  );
  // Do not fold a later-period credit into a prior-period invoice automatically.
  check(
    String(legacy.voucherDate) === String(original.voucherDate),
    "legacy credit and original invoice have different accounting dates"
  );
  const [marker] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.voucherId, legacyVoucherId),
        eq(accountingPostingRequests.sourceType, "retail-supplier-item-delete"),
        eq(accountingPostingRequests.sourceId, String(plan.movementId)),
        eq(accountingPostingRequests.idempotencyKey, `supplier-item-delete:${plan.movementId}`)
      )
    );
  check(marker, "legacy credit has no matching posting identity");
  await checkLegacyEntries(tx, plan, legacyVoucherId, native, base);
}

async function lockPurchasePosting(
  tx: DbTransaction,
  plan: RetailPurchaseRemoval,
  oldNative: Decimal,
  oldBase: Decimal
) {
  const { companyId, originalVoucherId, operationId } = plan;
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, originalVoucherId)))
    .for("update");
  const inventory = entries.find((row) => row.ledgerAccountId === plan.inventoryAccountId && row.supplierId == null);
  const supplier = entries.find((row) => row.supplierId === plan.supplierId && row.ledgerAccountId == null);
  check(
    entries.length === 2 &&
      inventory &&
      supplier &&
      matchesSide(inventory, "debit", oldNative, oldBase, plan.currency) &&
      matchesSide(supplier, "credit", oldNative, oldBase, plan.currency),
    "original inventory and supplier entries do not reconcile"
  );
  const [source] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.voucherId, originalVoucherId),
        eq(accountingPostingRequests.sourceType, "retail-supplier-purchase"),
        eq(accountingPostingRequests.sourceId, String(operationId))
      )
    );
  check(source, "original accounting identity is missing");
  return { inventory, supplier };
}
