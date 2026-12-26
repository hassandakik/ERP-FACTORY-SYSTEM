import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, isNull } from "drizzle-orm";
import {
  retailProductVariants,
  retailVariantInventory,
  retailStockMovements,
  retailStockOperations,
  vouchers,
  voucherEntries,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db, type DbTransaction } from "../../db";
import { assertVoucherEditableTx } from "../accounting/voucherCorrection";
import { reviseRetailPurchaseForRemovedItemTx } from "./reviseRetailPurchaseForRemovedItem";
import { addMovement, setInventoryQuantity } from "./retailStockLedger";
import { savedRetailSupplierPurchaseItems } from "./retailSupplierPurchaseHistory";

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function positiveId(value: unknown): number {
  const id = Number(value);
  check(Number.isSafeInteger(id) && id > 0, "Invalid original supplier receipt identity");
  return id;
}

/** Deliberately refuse stock with ambiguous purchase provenance, including sales and restocks.
 * No guessed supplier, current catalogue cost, or current exchange rate is ever used. */
async function loadDeletionPlan(tx: DbTransaction, companyId: number, variantId: number) {
  const received = await lockReceivedItem(tx, companyId, variantId);
  const { variant, movement, quantity, locationId } = received;
  const { stock, operationId, data, supplierId, originalVoucherId } = await verifyReceipt(
    tx,
    companyId,
    variantId,
    received
  );
  const { original } = await lockOriginalVoucher(tx, companyId, originalVoucherId, operationId, locationId);
  const { supplierEntry, inventoryEntry, inventoryAccountId } = await loadPurchaseEntries(
    tx,
    companyId,
    originalVoucherId,
    supplierId
  );
  const { currency, rate, fullNative, fullBase } = reconcilePosting();
  const unitCost = new Decimal(String(movement.metadata.invoiceUnitCost));
  const native = unitCost.times(quantity);
  const base = native.div(rate);
  check(
    unitCost.isFinite() &&
      native.gte(0) &&
      native.lte(fullNative) &&
      base.lte(fullBase) &&
      new Decimal(stock.averageCost).times(quantity).toDecimalPlaces(2).eq(base.toDecimalPlaces(2)),
    "Original purchase cost no longer reconciles to the inventory"
  );
  check(
    fullNative.minus(native).gt(0),
    "The remaining invoice must stay positive; a zero-total invoice requires a dedicated void"
  );
  await assertVoucherEditableTx(tx, originalVoucherId, { companyId });
  // Refuse fractional-cent credits rather than accumulating rounding differences across invoice lines.
  check(
    native.eq(native.toDecimalPlaces(2)) && base.eq(base.toDecimalPlaces(2)),
    "This purchase requires a manual fractional-cent supplier credit"
  );
  const [supplier] = await tx
    .select({ name: companyScopedSuppliers.legalName })
    .from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.companyId, companyId), eq(companyScopedSuppliers.id, supplierId)));
  check(supplier, "Original supplier does not belong to this company");
  const plan = {
    companyId,
    variantId,
    barcode: variant.barcode,
    quantity,
    locationId,
    operationId,
    originalVoucherId,
    movementId: movement.id,
    supplierId,
    supplierName: supplier.name,
    inventoryAccountId,
    invoiceReference: String(data.invoiceReference),
    currency,
    exchangeRate: rate.toFixed(6),
    amount: native.toFixed(2),
    baseAmount: base.toFixed(2),
    invoiceTotalBefore: fullNative.toFixed(6),
    invoiceTotalAfter: fullNative.minus(native).toFixed(6),
  };
  return { ...plan, confirmationHash: createHash("sha256").update(JSON.stringify(plan)).digest("hex") };
  function reconcilePosting() {
    const currency = String(data.currency);
    const rate = new Decimal(String(data.exchangeRate));
    const fullNative = new Decimal(String(data.purchaseTotal));
    const fullBase = new Decimal(String(data.baseTotal));
    function entryAmountsMatch() {
      return (
        supplierEntry.transactionCurrency === currency &&
        inventoryEntry.transactionCurrency === currency &&
        fullNative.eq(supplierEntry.transactionCreditAmount ?? 0) &&
        fullNative.eq(inventoryEntry.transactionDebitAmount ?? 0) &&
        baseAmountsMatch()
      );
    }
    function baseAmountsMatch() {
      return (
        fullBase.eq(supplierEntry.baseCreditAmount ?? 0) &&
        fullBase.eq(inventoryEntry.baseDebitAmount ?? 0) &&
        new Decimal(supplierEntry.debitAmount ?? 0).isZero() &&
        new Decimal(inventoryEntry.creditAmount ?? 0).isZero()
      );
    }
    check(
      rate.isFinite() &&
        rate.gt(0) &&
        currency === original.currency &&
        rate.eq(original.exchangeRate ?? 0) &&
        currency === movement.metadata.invoiceCurrency &&
        (currency !== "USD" || rate.eq(1)) &&
        entryAmountsMatch(),
      "Original purchase currency or voucher amounts do not reconcile"
    );
    return { currency, rate, fullNative, fullBase };
  }
}

export async function previewRetailSupplierItemDeletion(companyId: number, variantId: number) {
  return db.transaction((tx) => loadDeletionPlan(tx, companyId, variantId));
}

/** Atomically reduce the original invoice\'s supplier and inventory lines,
 * remove stock, retain historical evidence, and hide the item from active catalogue/POS. */
export async function deleteRetailSupplierItem(
  companyId: number,
  variantId: number,
  confirmationHash: string,
  actor: { userId: string; username?: string | null }
) {
  return db.transaction(async (tx) => {
    const plan = await loadDeletionPlan(tx, companyId, variantId);
    check(plan.confirmationHash === confirmationHash, "Item or supplier credit changed; reopen the deletion preview");
    const sourceId = String(plan.movementId);
    const idempotencyKey = "supplier-item-delete:" + sourceId;
    const [operation] = await tx
      .insert(retailStockOperations)
      .values({
        companyId,
        operationType: "supplier_item_delete",
        idempotencyKey,
        referenceId: String(plan.operationId),
        createdBy: actor.userId,
        metadata: plan,
      })
      .onConflictDoNothing()
      .returning({ id: retailStockOperations.id });
    check(operation, "This supplier item has already been credited");
    const revised = await reviseRetailPurchaseForRemovedItemTx(tx, plan, operation.id, actor);
    await setInventoryQuantity(tx, companyId, variantId, plan.locationId, 0, 0);
    await addMovement(tx, {
      companyId,
      variantId,
      locationId: plan.locationId,
      movementType: "supplier_item_delete",
      quantityDelta: -plan.quantity,
      before: plan.quantity,
      after: 0,
      eventKey: idempotencyKey,
      referenceType: "supplier_item_delete",
      referenceId: operation.id,
      createdBy: actor.userId,
      metadata: { ...plan, voucherId: revised.voucherId, consolidatedIntoOriginal: true },
    });
    await tx
      .update(retailProductVariants)
      .set({ active: false, updatedAt: new Date() })
      .where(and(eq(retailProductVariants.companyId, companyId), eq(retailProductVariants.id, variantId)));
    await tx
      .update(retailStockOperations)
      .set({ metadata: { ...plan, voucherId: revised.voucherId, consolidatedIntoOriginal: true } })
      .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operation.id)));
    return { ...plan, ...revised };
  });
}
async function lockReceivedItem(tx: DbTransaction, companyId: number, variantId: number) {
  const [variant] = await tx
    .select()
    .from(retailProductVariants)
    .where(and(eq(retailProductVariants.companyId, companyId), eq(retailProductVariants.id, variantId)))
    .for("update");
  check(variant?.active, "Item is not active or was already deleted");
  const stocks = await tx
    .select()
    .from(retailVariantInventory)
    .where(and(eq(retailVariantInventory.companyId, companyId), eq(retailVariantInventory.variantId, variantId)))
    .orderBy(retailVariantInventory.locationId)
    .for("update");
  const movements = await tx
    .select()
    .from(retailStockMovements)
    .where(and(eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.variantId, variantId)))
    .limit(2);
  const movement = movements[0];
  check(
    movements.length === 1 &&
      movement?.movementType === "receive" &&
      movement.referenceType === "supplier_purchase" &&
      Number(movement.quantityBefore) === 0,
    "Deletion with supplier credit is only available for untouched supplier-imported items. Sales, transfers, restocks or adjustments require review."
  );
  const quantity = Number(movement.quantityDelta);
  check(
    Number.isSafeInteger(quantity) && quantity > 0 && Number(movement.quantityAfter) === quantity,
    "Original stock receipt quantity is invalid"
  );
  const locationId = movement.locationId;
  return { variant, stocks, movement, quantity, locationId };
}
async function lockOriginalVoucher(
  tx: DbTransaction,
  companyId: number,
  originalVoucherId: number,
  operationId: number,
  locationId: number
) {
  const [original] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, originalVoucherId)))
    .for("update");
  check(
    original &&
      !original.deletedAt &&
      !original.optional &&
      original.postedByEngine &&
      original.voucherNumber === "RETAIL-SUP-" + operationId &&
      original.locationId === locationId &&
      !original.reversalOfVoucherId,
    "Original purchase voucher is no longer valid"
  );
  const [reversed] = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.reversalOfVoucherId, originalVoucherId),
        isNull(vouchers.deletedAt)
      )
    );
  check(!reversed, "Original purchase was already reversed");
  return { original };
}
async function loadPurchaseEntries(
  tx: DbTransaction,
  companyId: number,
  originalVoucherId: number,
  supplierId: number
) {
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, originalVoucherId)));
  const supplierEntry = entries.find((row) => row.supplierId === supplierId);
  const inventoryEntry = entries.find((row) => row.ledgerAccountId && !row.supplierId);
  const inventoryAccountId = inventoryEntry?.ledgerAccountId;
  check(
    entries.length === 2 && supplierEntry && inventoryEntry && inventoryAccountId,
    "Original supplier and inventory posting could not be verified"
  );
  return { supplierEntry, inventoryEntry, inventoryAccountId };
}
async function verifyReceipt(
  tx: DbTransaction,
  companyId: number,
  variantId: number,
  received: Awaited<ReturnType<typeof lockReceivedItem>>
) {
  const { stocks, locationId, quantity, movement, variant } = received;
  const stock = stocks.find((row) => row.locationId === locationId);
  check(
    stock &&
      Number(stock.quantity) === quantity &&
      stocks.every((row) => row.locationId === locationId || Number(row.quantity) === 0),
    "The complete original quantity must still be at the receiving location"
  );
  const operationId = positiveId(movement.referenceId);
  // The original invoice row lock also serializes credits for different items on that invoice.
  const [receipt] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, operationId),
        eq(retailStockOperations.operationType, "supplier_purchase")
      )
    )
    .for("update");
  check(receipt, "Original supplier receipt is missing");
  const data = receipt.metadata;
  const supplierId = positiveId(data.supplierId);
  const originalVoucherId = positiveId(data.voucherId);
  const items = savedRetailSupplierPurchaseItems(data).filter((item) => item.variantId === variantId);
  const item = items[0];
  check(
    items.length === 1 &&
      item.quantity === quantity &&
      item.barcode === variant.barcode &&
      movement.eventKey === "supplier-purchase:" + operationId + ":" + item.rowNumber &&
      Number(data.locationId) === locationId &&
      Number(movement.metadata.supplierId) === supplierId &&
      movement.metadata.barcode === variant.barcode,
    "Original supplier receipt does not reconcile to this item"
  );
  return { stock, operationId, data, supplierId, originalVoucherId };
}
