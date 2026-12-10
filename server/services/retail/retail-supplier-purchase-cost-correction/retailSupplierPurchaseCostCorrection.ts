import Decimal from "decimal.js";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  accountingPostingRequests, ledgerAccounts, retailProductVariants, retailStockMovements,
  retailStockOperations, retailVariantInventory, voucherEntries, vouchers,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { normalizeVoucherEntryAmounts } from "../../accounting/currencyAmounts";
import { assertVoucherEditableTx, recordVoucherEditAuditTx } from "../../accounting/voucherCorrection";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import { writeAuditEvent } from "../../audit";
import { ensureRetailAccountingSettingsTx } from "../retail-accounting-settings/retailAccountingSettingsService";
import { savedRetailSupplierPurchaseItems } from "../retailSupplierPurchaseHistory";
import { verifyReversedRetailSaleMovementsTx } from "../verifyReversedRetailSaleMovements";
import { readZeroValuePurchasePosting, loadZeroValuePurchaseVoucherTx, retireZeroValuePurchaseVoucherTx, repostZeroValuePurchaseTx } from "./retailZeroValuePurchasePosting";

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("Original Retail purchase correction refused: " + message);
}

const money = (value: unknown) => new Decimal(String(value ?? 0));
const cents = (value: Decimal) => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const id = (value: unknown) => Number(value);

type CorrectionInput = {
  companyId: number;
  productId: number;
  variantId: number;
  newUnitCost: number;
  costChanged: boolean;
  quantitiesUnchanged: boolean;
  mayEditPurchase: boolean;
  actor: { userId: string; username?: string | null };
  expectedLegacyVoucherIds?: readonly number[];
};

type Movement = typeof retailStockMovements.$inferSelect;
type Stock = typeof retailVariantInventory.$inferSelect;

/** Prove that one receipt still owns every unit, even after internal transfers. */
export function verifyRetailPurchaseStockProvenance(
  movements: Movement[], stocks: Stock[], verifiedSaleMovements: ReadonlySet<number> = new Set()
) {
  const receipts = movements.filter(row => row.referenceType === "supplier_purchase" && row.movementType === "receive");
  check(receipts.length === 1, "the item must come from exactly one supplier receipt");
  const receipt = receipts[0];
  check(money(receipt.quantityBefore).isZero() && money(receipt.quantityDelta).gt(0), "receipt was not an initial stock intake");
  const quantityByLocation = new Map<number, Decimal>();
  const transfers = new Map<string, Movement[]>();
  for (const row of movements) {
    if (row.id !== receipt.id && !verifiedSaleMovements.has(row.id)) {
      check(row.referenceType === "retail_transfer" && ["transfer_in", "transfer_out"].includes(row.movementType)
        && !!row.referenceId, "sold, returned, received again or adjusted items need a dedicated correction");
      const revision = row.metadata.phase === "dispatch" || row.metadata.phase === "receive"
        ? 0 : Number(row.metadata.revision ?? 0);
      check(Number.isSafeInteger(revision) && revision >= 0, "invalid transfer correction revision");
      const key = row.referenceId + ":" + revision;
      const group = transfers.get(key) ?? [];
      group.push(row);
      transfers.set(key, group);
    }
    const before = quantityByLocation.get(row.locationId) ?? money(0);
    const after = before.plus(money(row.quantityDelta));
    check(before.eq(row.quantityBefore) && after.eq(row.quantityAfter) && after.gte(0), "stock movement chain does not reconcile");
    quantityByLocation.set(row.locationId, after);
  }
  for (const rows of transfers.values()) {
    check(rows.length === 2 && rows[0].locationId !== rows[1].locationId
      && rows[0].movementType !== rows[1].movementType
      && money(rows[0].quantityDelta).plus(rows[1].quantityDelta).isZero(), "transfer is not a complete internal pair");
  }
  const actual = new Map(stocks.map(row => [row.locationId, money(row.quantity)]));
  for (const location of new Set([...actual.keys(), ...quantityByLocation.keys()])) {
    check((actual.get(location) ?? money(0)).eq(quantityByLocation.get(location) ?? money(0)), "current inventory differs from receipt/transfer history");
  }
  const quantity = stocks.reduce((sum, row) => sum.plus(money(row.quantity)), money(0));
  check(quantity.eq(receipt.quantityDelta), "the complete original quantity is no longer available");
  return { receipt, quantity };
}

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
  const legacy = await tx.select().from(vouchers).where(and(
    eq(vouchers.companyId, companyId), eq(vouchers.description, description),
    isNull(vouchers.deletedAt), sql`${vouchers.voucherNumber} LIKE 'RETAIL-STK-PRODUCT-%'`,
  )).orderBy(vouchers.id).for("update");
  if (!input.costChanged && !legacy.length) return false;

  const [variant] = await tx.select().from(retailProductVariants).where(and(
    eq(retailProductVariants.companyId, companyId), eq(retailProductVariants.id, variantId),
    eq(retailProductVariants.productId, productId),
  )).for("update");
  check(variant, "item not found");
  const stocks = await tx.select().from(retailVariantInventory).where(and(
    eq(retailVariantInventory.companyId, companyId), eq(retailVariantInventory.variantId, variantId),
  )).orderBy(retailVariantInventory.locationId).for("update");
  const movements = await tx.select().from(retailStockMovements).where(and(
    eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.variantId, variantId),
  )).orderBy(retailStockMovements.id);
  if (!movements.some(row => row.referenceType === "supplier_purchase")) return false;
  if (!legacy.length && stocks.every(row => money(row.quantity).isZero())) return false;
  check(input.mayEditPurchase, "an administrator or owner must correct a supplier purchase");
  check(input.quantitiesUnchanged, "change purchase cost separately from stock quantities");
  const verifiedSaleMovements = await verifyReversedRetailSaleMovementsTx(tx, companyId, variantId, movements);
  const { receipt: movement, quantity } = verifyRetailPurchaseStockProvenance(movements, stocks, verifiedSaleMovements);

  const operationId = id(movement.referenceId);
  check(Number.isSafeInteger(operationId) && operationId > 0, "receipt identity is invalid");
  const [operation] = await tx.select().from(retailStockOperations).where(and(
    eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId),
    eq(retailStockOperations.operationType, "supplier_purchase"),
  )).for("update");
  check(operation, "original supplier receipt not found");
  const data = operation.metadata;
  const items = savedRetailSupplierPurchaseItems(data);
  const matched = items.filter(item => item.variantId === variantId);
  const item = matched[0];
  check(matched.length === 1 && item.barcode === variant.barcode && quantity.eq(item.quantity)
    && movement.eventKey === `supplier-purchase:${operationId}:${item.rowNumber}`
    && movement.locationId === id(data.locationId) && movement.metadata.barcode === item.barcode
    && id(movement.metadata.supplierId) === id(data.supplierId), "supplier receipt does not identify this stock");
  check(typeof item.unitCost === "string", "historical unit cost missing");

  const currency = String(data.currency);
  const rate = money(data.exchangeRate);
  const oldUnit = money(item.unitCost);
  const oldNativeTotal = money(data.purchaseTotal);
  const oldBaseTotal = money(data.baseTotal);
  check(rate.isFinite() && rate.gt(0) && oldUnit.isFinite() && oldUnit.gte(0)
    && oldUnit.eq(money(movement.metadata.invoiceUnitCost)) && movement.metadata.invoiceCurrency === currency
    && oldUnit.div(rate).toDecimalPlaces(6).eq(money(movement.metadata.unitCostBase))
    && items.every(line => typeof line.unitCost === "string")
    && items.reduce((sum, line) => sum.plus(money(line.unitCost).times(line.quantity)), money(0)).eq(oldNativeTotal)
    && oldNativeTotal.div(rate).toDecimalPlaces(6).eq(oldBaseTotal), "historical receipt costs or exchange rate do not reconcile");

  const originalId = id(data.voucherId);
  const zeroPosting = readZeroValuePurchasePosting(data);
  const context = zeroPosting ? null : await assertVoucherEditableTx(tx, originalId, { companyId });
  const original = context?.voucher ?? await loadZeroValuePurchaseVoucherTx(tx, companyId, operationId, zeroPosting!);
  const postedNativeTotal = zeroPosting ? money(zeroPosting.previousNativeTotal) : oldNativeTotal;
  const postedBaseTotal = zeroPosting ? money(zeroPosting.previousBaseTotal) : oldBaseTotal;
  check(original.postedByEngine && !original.optional && original.sourceModule === "Retail"
    && original.voucherNumber === `RETAIL-SUP-${operationId}${zeroPosting ? "~DEL" + originalId : ""}`
    && original.locationId === movement.locationId && original.currency === currency
    && money(original.exchangeRate).eq(rate), "original voucher identity changed");
  const entries = await tx.select().from(voucherEntries).where(and(
    eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, originalId),
  )).for("update");
  const inventory = entries.find(row => row.ledgerAccountId != null && row.supplierId == null);
  const supplier = entries.find(row => row.supplierId === id(data.supplierId) && row.ledgerAccountId == null);
  check(entries.length === 2 && inventory && supplier && inventory.ledgerAccountId != null
    && inventory.transactionCurrency === currency && supplier.transactionCurrency === currency
    && money(inventory.transactionDebitAmount).eq(postedNativeTotal)
    && money(supplier.transactionCreditAmount).eq(postedNativeTotal)
    && money(inventory.baseDebitAmount).eq(postedBaseTotal)
    && money(supplier.baseCreditAmount).eq(postedBaseTotal)
    && money(inventory.transactionCreditAmount).isZero() && money(supplier.transactionDebitAmount).isZero()
    && money(inventory.baseCreditAmount).isZero() && money(supplier.baseDebitAmount).isZero()
    && entries.every(line => !line.bankAccountId && !line.customerId && !line.employeeId && !line.fixedAssetId && !line.factorySupplierId)
    && money(inventory.creditAmount).isZero() && money(supplier.debitAmount).isZero()
    && money(inventory.debitAmount).eq(cents(postedBaseTotal))
    && money(supplier.creditAmount).eq(cents(postedBaseTotal))
    && money(original.totalAmount).eq(cents(postedBaseTotal)), "original inventory and supplier entries do not reconcile");
  const [source] = await tx.select().from(accountingPostingRequests).where(and(
    eq(accountingPostingRequests.companyId, companyId), eq(accountingPostingRequests.voucherId, originalId),
    eq(accountingPostingRequests.sourceType, "retail-supplier-purchase"),
    eq(accountingPostingRequests.sourceId, String(operationId)),
  ));
  check(source, "original supplier posting identity is missing");

  // A transfer to a location with its own inventory ledger needs a more detailed
  // accounting reallocation. Do not silently move value onto the wrong account.
  for (const stock of stocks.filter(row => money(row.quantity).gt(0))) {
    const settings = await ensureRetailAccountingSettingsTx(tx, companyId, stock.locationId);
    check(settings.inventoryAssetLedgerAccountId === inventory.ledgerAccountId, "stock is held under a different inventory account");
  }

  let legacyDelta = money(0);
  const legacyIds = legacy.map(row => row.id);
  if (input.expectedLegacyVoucherIds) {
    check([...input.expectedLegacyVoucherIds].sort((a, b) => a - b).join(",") === legacyIds.join(","), "legacy voucher identities changed");
  }
  if (legacyIds.length) {
    const markers = await tx.select().from(accountingPostingRequests).where(and(
      eq(accountingPostingRequests.companyId, companyId), inArray(accountingPostingRequests.voucherId, legacyIds),
      eq(accountingPostingRequests.sourceType, "retail-stock-product"),
    ));
    const [adjustment] = await tx.select({ id: ledgerAccounts.id }).from(ledgerAccounts).where(and(
      eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, "RETAIL-INVENTORY-ADJUSTMENT"),
    ));
    check(adjustment && markers.length === legacyIds.length, "legacy journal provenance is missing");
    for (const journal of legacy) {
      await assertVoucherEditableTx(tx, journal.id, { companyId, purpose: "delete" });
      check(journal.postedByEngine && !journal.optional && !journal.reversalOfVoucherId
        && journal.sourceModule === "Retail" && journal.currency === "USD"
        && markers.some(marker => marker.voucherId === journal.id), "legacy adjustment is not a live Retail stock journal");
      const lines = await tx.select().from(voucherEntries).where(and(
        eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, journal.id),
      )).for("update");
      const inv = lines.find(line => line.ledgerAccountId === inventory.ledgerAccountId && line.supplierId == null);
      const adj = lines.find(line => line.ledgerAccountId === adjustment.id && line.supplierId == null);
      check(lines.length === 2 && inv && adj && lines.every(line => line.bankAccountId == null && line.customerId == null)
        && inv.transactionCurrency === "USD" && adj.transactionCurrency === "USD", "legacy adjustment contains other accounting effects");
      const delta = money(inv.debitAmount).minus(inv.creditAmount ?? 0);
      check(delta.plus(money(adj.debitAmount).minus(adj.creditAmount ?? 0)).isZero()
        && delta.abs().eq(journal.totalAmount), "legacy adjustment is not balanced");
      legacyDelta = legacyDelta.plus(delta);
    }
  }
  const currentValue = stocks.reduce((sum, row) => sum.plus(money(row.quantity).times(money(row.averageCost))), money(0));
  check(cents(currentValue).eq(cents(oldUnit.div(rate).times(quantity)).plus(legacyDelta)),
    "legacy adjustments do not explain current inventory value");

  const newCost = money(input.newUnitCost);
  const newNativeUnit = newCost.times(rate);
  check(newCost.isFinite() && newCost.gte(0) && newNativeUnit.eq(newNativeUnit.toDecimalPlaces(4)),
    "new purchase cost exceeds the original receipt's supported precision");
  const newNativeTotal = oldNativeTotal.plus(newNativeUnit.minus(oldUnit).times(quantity));
  check(newNativeTotal.isFinite() && newNativeTotal.gte(0) && newNativeTotal.lt("100000000000000"),
    "corrected supplier receipt amount is outside the supported ledger precision");
  const normalized = { transactionCurrency: currency, baseCurrency: "USD", historicalRate: rate.toFixed(6) };
  const debit = newNativeTotal.isZero() ? null : normalizeVoucherEntryAmounts({
    ...normalized, transactionDebitAmount: newNativeTotal.toFixed(6), transactionCreditAmount: "0",
  });
  const credit = newNativeTotal.isZero() ? null : normalizeVoucherEntryAmounts({
    ...normalized, transactionDebitAmount: "0", transactionCreditAmount: newNativeTotal.toFixed(6),
  });
  const newBaseTotal = debit?.baseDebitAmount ?? "0.000000";
  const baseDelta = cents(money(newBaseTotal)).minus(cents(oldBaseTotal));
  check(baseDelta.minus(legacyDelta).eq(cents(newCost.times(quantity)).minus(cents(currentValue))),
    "revised voucher would not reconcile to the stock valuation");

  let voucherId = originalId;
  let zeroValuePosting = zeroPosting;
  if (debit && credit) {
    if (zeroPosting) {
      voucherId = await repostZeroValuePurchaseTx(tx, {
        companyId, operationId, original, inventory, supplier, nativeTotal: newNativeTotal, actor: input.actor,
      });
      zeroValuePosting = null;
    } else {
      await tx.update(voucherEntries).set(debit).where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.id, inventory.id)));
      await tx.update(voucherEntries).set(credit).where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.id, supplier.id)));
      await tx.update(vouchers).set({ totalAmount: debit.debitAmount }).where(and(
        eq(vouchers.companyId, companyId), eq(vouchers.id, originalId),
      ));
    }
  } else if (!zeroPosting) {
    zeroValuePosting = await retireZeroValuePurchaseVoucherTx(
      tx, companyId, operationId, originalId, oldNativeTotal, oldBaseTotal, input.actor
    );
  }
  check(Array.isArray(data.items), "supplier receipt items missing");
  const nextItems = data.items.map((line: unknown) => {
    check(!!line && typeof line === "object", "invalid receipt line");
    const row = line as Record<string, unknown>;
    return id(row.variantId) === variantId ? { ...row, unitCost: newNativeUnit.toFixed(4) } : row;
  });
  await tx.update(retailStockOperations).set({ metadata: {
    ...data, items: nextItems, voucherId, zeroValuePosting, purchaseTotal: newNativeTotal.toFixed(6), baseTotal: newBaseTotal,
  } }).where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)));
  await tx.update(retailStockMovements).set({ metadata: {
    ...movement.metadata, invoiceUnitCost: newNativeUnit.toFixed(4), unitCostBase: newCost.toFixed(6),
    originalInvoiceUnitCost: movement.metadata.originalInvoiceUnitCost ?? movement.metadata.invoiceUnitCost,
  } }).where(and(eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.id, movement.id)));
  if (context && debit && credit) await recordVoucherEditAuditTx(tx, {
    voucherId: originalId, before: context.before, actor: { userId: input.actor.userId, username: input.actor.username ?? undefined, companyId },
    reason: "Correct original Retail supplier purchase unit cost",
    extra: { retailPurchaseItem: { old: item, new: { ...item, unitCost: newNativeUnit.toFixed(4) } } },
  });
  await writeAuditEvent({
    userId: input.actor.userId, username: input.actor.username ?? undefined, companyId, action: "update", tableName: "retail_stock_operations", recordId: operationId,
    recordIdentifier: String(data.invoiceReference), reason: "Original purchase cost correction",
    changes: { unitCost: { old: oldUnit.toFixed(4), new: newNativeUnit.toFixed(4) },
      variantId: { new: variantId }, voucherId: { old: originalId, new: voucherId },
      zeroValuePosting: { old: zeroPosting, new: zeroValuePosting }, legacyVoucherIds: { new: legacyIds } },
  }, tx);
  if (legacyIds.length) {
    const retired = await retireVouchersTx(tx, { companyId, voucherIds: legacyIds, actor: { userId: input.actor.userId, username: input.actor.username ?? input.actor.userId },
      reason: "Superseded by audited correction of the original Retail supplier purchase",
      metadata: { originalVoucherId: originalId, variantId },
    });
    check(retired.length === legacyIds.length, "not every superseded journal could be retired");
  }
  return true;
}
