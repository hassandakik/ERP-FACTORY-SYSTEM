/** Evidence loaders for correcting an original Retail supplier purchase cost: stock, receipt, voucher and entries. */
import type Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import {
  retailProductVariants,
  retailStockMovements,
  retailStockOperations,
  retailVariantInventory,
  voucherEntries,
  type Voucher,
  type VoucherEntry,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertVoucherEditableTx } from "../../accounting/voucherCorrection";
import { savedRetailSupplierPurchaseItems, type RetailSupplierPurchaseItem } from "../retailSupplierPurchaseHistory";
import { verifyReversedRetailSaleMovementsTx } from "../verifyReversedRetailSaleMovements";
import { readZeroValuePurchasePosting, loadZeroValuePurchaseVoucherTx } from "./retailZeroValuePurchasePosting";
import { defined } from "@shared/defined";
import { check, money, cents, id } from "./retailPurchaseCorrectionGuards";
import { verifyRetailPurchaseStockProvenance } from "./retailPurchaseStockProvenance";

export type CorrectionInput = {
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
type Variant = typeof retailProductVariants.$inferSelect;
export type SupplierReceipt = {
  operationId: number;
  data: Record<string, unknown>;
  items: RetailSupplierPurchaseItem[];
  item: RetailSupplierPurchaseItem;
};
export type ReceiptCosts = {
  currency: string;
  rate: Decimal;
  oldUnit: Decimal;
  oldNativeTotal: Decimal;
  oldBaseTotal: Decimal;
};
type PostedTotals = { native: Decimal; base: Decimal };

/** Locks the variant and its stock and proves one supplier receipt still owns every unit; null when nothing to correct. */
export async function loadCorrectionStockTx(tx: DbTransaction, input: CorrectionInput, legacyCount: number) {
  const { companyId, productId, variantId } = input;
  const [variant] = await tx
    .select()
    .from(retailProductVariants)
    .where(
      and(
        eq(retailProductVariants.companyId, companyId),
        eq(retailProductVariants.id, variantId),
        eq(retailProductVariants.productId, productId)
      )
    )
    .for("update");
  check(variant, "item not found");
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
    .orderBy(retailStockMovements.id);
  if (!movements.some((row) => row.referenceType === "supplier_purchase")) return null;
  if (!legacyCount && stocks.every((row) => money(row.quantity).isZero())) return null;
  check(input.mayEditPurchase, "an administrator or owner must correct a supplier purchase");
  check(input.quantitiesUnchanged, "change purchase cost separately from stock quantities");
  const verifiedSaleMovements = await verifyReversedRetailSaleMovementsTx(tx, companyId, variantId, movements);
  const { receipt: movement, quantity } = verifyRetailPurchaseStockProvenance(movements, stocks, verifiedSaleMovements);
  return { variant, stocks, movement, quantity };
}

/** Locks the original supplier receipt operation and proves it identifies this stock. */
export async function loadSupplierReceiptTx(
  tx: DbTransaction,
  companyId: number,
  variantId: number,
  target: { variant: Variant; movement: Movement; quantity: Decimal }
): Promise<SupplierReceipt> {
  const { variant, movement, quantity } = target;
  const operationId = id(movement.referenceId);
  check(Number.isSafeInteger(operationId) && operationId > 0, "receipt identity is invalid");
  const [operation] = await tx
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
  check(operation, "original supplier receipt not found");
  const data = operation.metadata;
  const items = savedRetailSupplierPurchaseItems(data);
  const matched = items.filter((item) => item.variantId === variantId);
  const item = matched[0];
  check(
    matched.length === 1 &&
      item.barcode === variant.barcode &&
      quantity.eq(item.quantity) &&
      movement.eventKey === `supplier-purchase:${operationId}:${item.rowNumber}` &&
      movement.locationId === id(data.locationId) &&
      movement.metadata.barcode === item.barcode &&
      id(movement.metadata.supplierId) === id(data.supplierId),
    "supplier receipt does not identify this stock"
  );
  check(typeof item.unitCost === "string", "historical unit cost missing");
  return { operationId, data, items, item };
}

/** The receipt's historical costs and exchange rate, proven to reconcile with the stock movement. */
export function receiptCosts({ data, items, item }: SupplierReceipt, movement: Movement): ReceiptCosts {
  const currency = String(data.currency);
  const rate = money(data.exchangeRate);
  const oldUnit = money(item.unitCost);
  const oldNativeTotal = money(data.purchaseTotal);
  const oldBaseTotal = money(data.baseTotal);
  check(
    rate.isFinite() &&
      rate.gt(0) &&
      oldUnit.isFinite() &&
      oldUnit.gte(0) &&
      oldUnit.eq(money(movement.metadata.invoiceUnitCost)) &&
      movement.metadata.invoiceCurrency === currency &&
      oldUnit.div(rate).toDecimalPlaces(6).eq(money(movement.metadata.unitCostBase)) &&
      items.every((line) => typeof line.unitCost === "string") &&
      items.reduce((sum, line) => sum.plus(money(line.unitCost).times(line.quantity)), money(0)).eq(oldNativeTotal) &&
      oldNativeTotal.div(rate).toDecimalPlaces(6).eq(oldBaseTotal),
    "historical receipt costs or exchange rate do not reconcile"
  );
  return { currency, rate, oldUnit, oldNativeTotal, oldBaseTotal };
}

function originalVoucherMatches(
  original: Voucher,
  expected: { operationId: number; deletedSuffix: string; locationId: number; currency: string; rate: Decimal }
): boolean {
  return (
    original.postedByEngine &&
    !original.optional &&
    original.sourceModule === "Retail" &&
    original.voucherNumber === `RETAIL-SUP-${expected.operationId}${expected.deletedSuffix}` &&
    original.locationId === expected.locationId &&
    original.currency === expected.currency &&
    money(original.exchangeRate).eq(expected.rate)
  );
}

/** Loads the original purchase voucher (live and editable, or the retired zero-value generation). */
export async function loadOriginalVoucherTx(
  tx: DbTransaction,
  companyId: number,
  { operationId, data }: SupplierReceipt,
  costs: ReceiptCosts,
  movement: Movement
) {
  const originalId = id(data.voucherId);
  const zeroPosting = readZeroValuePurchasePosting(data);
  const context = zeroPosting ? null : await assertVoucherEditableTx(tx, originalId, { companyId });
  const original = context
    ? context.voucher
    : await loadZeroValuePurchaseVoucherTx(
        tx,
        companyId,
        operationId,
        defined(zeroPosting, "zero-value purchase posting")
      );
  const postedNativeTotal = zeroPosting ? money(zeroPosting.previousNativeTotal) : costs.oldNativeTotal;
  const postedBaseTotal = zeroPosting ? money(zeroPosting.previousBaseTotal) : costs.oldBaseTotal;
  check(
    originalVoucherMatches(original, {
      operationId,
      deletedSuffix: zeroPosting ? "~DEL" + originalId : "",
      locationId: movement.locationId,
      currency: costs.currency,
      rate: costs.rate,
    }),
    "original voucher identity changed"
  );
  const posted: PostedTotals = { native: postedNativeTotal, base: postedBaseTotal };
  return { originalId, zeroPosting, context, original, posted };
}

function entryAmountsReconcile(
  inventory: VoucherEntry,
  supplier: VoucherEntry,
  currency: string,
  posted: PostedTotals
): boolean {
  return (
    inventory.transactionCurrency === currency &&
    supplier.transactionCurrency === currency &&
    money(inventory.transactionDebitAmount).eq(posted.native) &&
    money(supplier.transactionCreditAmount).eq(posted.native) &&
    money(inventory.baseDebitAmount).eq(posted.base) &&
    money(supplier.baseCreditAmount).eq(posted.base) &&
    money(inventory.transactionCreditAmount).isZero() &&
    money(supplier.transactionDebitAmount).isZero() &&
    money(inventory.baseCreditAmount).isZero() &&
    money(supplier.baseDebitAmount).isZero()
  );
}

function ledgerAmountsReconcile(
  inventory: VoucherEntry,
  supplier: VoucherEntry,
  original: Voucher,
  posted: PostedTotals
): boolean {
  return (
    money(inventory.creditAmount).isZero() &&
    money(supplier.debitAmount).isZero() &&
    money(inventory.debitAmount).eq(cents(posted.base)) &&
    money(supplier.creditAmount).eq(cents(posted.base)) &&
    money(original.totalAmount).eq(cents(posted.base))
  );
}

/** Locks the original voucher's two entries and proves they are exactly the inventory and supplier legs. */
export async function verifyOriginalEntriesTx(
  tx: DbTransaction,
  companyId: number,
  scope: { originalId: number; supplierId: number; currency: string },
  original: Voucher,
  posted: PostedTotals
) {
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, scope.originalId)))
    .for("update");
  const inventory = entries.find((row) => row.ledgerAccountId != null && row.supplierId == null);
  const supplier = entries.find((row) => row.supplierId === scope.supplierId && row.ledgerAccountId == null);
  check(
    entries.length === 2 &&
      inventory &&
      supplier &&
      inventory.ledgerAccountId != null &&
      entryAmountsReconcile(inventory, supplier, scope.currency, posted) &&
      entries.every(
        (line) =>
          !line.bankAccountId && !line.customerId && !line.employeeId && !line.fixedAssetId && !line.factorySupplierId
      ) &&
      ledgerAmountsReconcile(inventory, supplier, original, posted),
    "original inventory and supplier entries do not reconcile"
  );
  return { inventory, supplier };
}
