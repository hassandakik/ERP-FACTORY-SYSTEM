import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import {
  retailStockMovements,
  retailStockOperations,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { savedRetailSupplierPurchaseItems } from "./retailSupplierPurchaseHistory";

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("Original Retail invoice correction refused: " + message);
}
export const money = (value: unknown) => new Decimal(String(value ?? 0));
export const cents = (value: Decimal) => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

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

export async function lockRemovalReceipt(tx: DbTransaction, plan: RetailPurchaseRemoval) {
  const { companyId, operationId, originalVoucherId } = plan;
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
  check(receipt, "original receipt not found");
  const data = receipt.metadata;
  check(
    Number(data.voucherId) === originalVoucherId &&
      Number(data.supplierId) === plan.supplierId &&
      Number(data.locationId) === plan.locationId &&
      String(data.invoiceReference) === plan.invoiceReference &&
      data.currency === plan.currency &&
      money(data.exchangeRate).eq(plan.exchangeRate),
    "receipt identity changed"
  );

  const { item, items } = selectedLine(data, plan);
  const native = money(plan.amount),
    base = money(plan.baseAmount),
    rate = money(plan.exchangeRate);
  const oldNative = money(data.purchaseTotal),
    oldBase = money(data.baseTotal);

  function validLineCost() {
    return (
      rate.isFinite() &&
      rate.gt(0) &&
      native.isFinite() &&
      native.gte(0) &&
      native.eq(money(item.unitCost).times(item.quantity)) &&
      native.div(rate).eq(base) &&
      native.eq(cents(native)) &&
      base.eq(cents(base))
    );
  }
  check(
    validLineCost() &&
      items.every((row) => typeof row.unitCost === "string") &&
      items.reduce((sum, row) => sum.plus(money(row.unitCost).times(row.quantity)), money(0)).eq(oldNative) &&
      oldNative.div(rate).toDecimalPlaces(6).eq(oldBase),
    "receipt costs do not reconcile"
  );
  const nextNative = oldNative.minus(native);
  // A wholly voided or zero-total invoice needs a separate source-owned void workflow.
  check(
    nextNative.gt(0),
    "the remaining invoice total must stay positive; use an invoice void for the final paid line"
  );

  const movement = await lockReceiptMovement(tx, plan, item, rate);
  return { data, items, native, base, rate, oldNative, oldBase, nextNative, movement };
}
function selectedLine(data: (typeof retailStockOperations.$inferSelect)["metadata"], plan: RetailPurchaseRemoval) {
  const { variantId } = plan;
  const items = savedRetailSupplierPurchaseItems(data);
  const selected = items.filter((item) => item.variantId === variantId);
  const item = selected[0];
  check(
    selected.length === 1 &&
      item.barcode === plan.barcode &&
      item.quantity === plan.quantity &&
      typeof item.unitCost === "string",
    "receipt line changed"
  );

  return { item: { ...item, unitCost: item.unitCost }, items };
}
async function lockReceiptMovement(
  tx: DbTransaction,
  plan: RetailPurchaseRemoval,
  item: ReturnType<typeof selectedLine>["item"],
  rate: Decimal
) {
  const { companyId, operationId, variantId } = plan;
  const [movement] = await tx
    .select()
    .from(retailStockMovements)
    .where(
      and(
        eq(retailStockMovements.companyId, companyId),
        eq(retailStockMovements.id, plan.movementId),
        eq(retailStockMovements.variantId, variantId)
      )
    )
    .for("update");
  check(
    movement &&
      movement.referenceType === "supplier_purchase" &&
      movement.movementType === "receive" &&
      movement.referenceId === String(operationId) &&
      movement.locationId === plan.locationId &&
      movement.eventKey === `supplier-purchase:${operationId}:${item.rowNumber}` &&
      money(movement.quantityBefore).isZero() &&
      money(movement.quantityDelta).eq(item.quantity) &&
      matchesReceiptMetadata(movement, item, plan, rate),
    "original stock receipt movement changed"
  );
  return movement;
}
function matchesReceiptMetadata(
  movement: typeof retailStockMovements.$inferSelect,
  item: ReturnType<typeof selectedLine>["item"],
  plan: RetailPurchaseRemoval,
  rate: Decimal
) {
  return (
    money(movement.quantityAfter).eq(item.quantity) &&
    movement.metadata.barcode === item.barcode &&
    !movement.metadata.removedFromPurchaseByOperationId &&
    Number(movement.metadata.supplierId) === plan.supplierId &&
    movement.metadata.invoiceCurrency === plan.currency &&
    money(movement.metadata.invoiceUnitCost).eq(item.unitCost) &&
    money(movement.metadata.unitCostBase).eq(money(item.unitCost).div(rate).toDecimalPlaces(6))
  );
}
