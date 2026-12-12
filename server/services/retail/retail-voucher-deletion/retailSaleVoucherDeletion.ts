import { and, eq, sql } from "drizzle-orm";
import {
  retailInventoryOpenings,
  retailPosPayments,
  retailPosReturns,
  retailPosSaleItems,
  retailPosSales,
  retailStockMovements,
  retailVariantInventory,
  type Voucher,
  type VoucherEntry,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirement";
import { cents } from "../retail-sack-custody/retailLedgerPosting";
import { ensureRetailAccountingSettingsTx } from "../retail-accounting-settings/retailAccountingSettingsService";
import { addMovement, lockInventoryRow } from "../retailStockLedger";
import { assertNoLiveSackStockTx } from "../shared/retailSackStockGuard";
import { refundRetailPaymentsTx, validateRetailShiftTx } from "../retail-financial/retailFinancialService";

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HttpError(409, message);
}

type SaleRow = typeof retailPosSales.$inferSelect;
type SaleItemRow = typeof retailPosSaleItems.$inferSelect;

/** Lock the original sale and prove it is an unreturned, unrefunded sale of this voucher. */
async function loadDeletableRetailSaleTx(tx: DbTransaction, voucher: Voucher, sourceId: string) {
  const companyId = voucher.companyId;
  const saleId = Number(sourceId);
  check(
    Number.isSafeInteger(saleId) &&
      saleId > 0 &&
      String(saleId) === sourceId &&
      voucher.voucherNumber === "RETAIL-SALE-" + sourceId,
    "Original Retail sale identity is invalid"
  );
  const [sale] = await tx
    .select()
    .from(retailPosSales)
    .where(and(eq(retailPosSales.companyId, companyId), eq(retailPosSales.id, saleId)))
    .for("update");
  check(
    sale && sale.accountingVoucherId === voucher.id && sale.locationId === voucher.locationId,
    "Original Retail sale is missing or does not match the voucher"
  );
  check(
    sale.status === "completed",
    "This Retail sale was already canceled; its existing cancellation must remain linked"
  );
  const [tracked] = await tx
    .select({ id: retailStockMovements.id })
    .from(retailStockMovements)
    .where(
      and(
        eq(retailStockMovements.companyId, companyId),
        eq(retailStockMovements.referenceType, "retail_pos_sale"),
        eq(retailStockMovements.referenceId, String(saleId)),
        sql`${retailStockMovements.metadata} ? 'sackAllocation'`
      )
    )
    .limit(1);
  check(!tracked, "This sale has tracked sack allocations; cancel through Retail POS instead of deleting the voucher");
  const [returned] = await tx
    .select({ id: retailPosReturns.id })
    .from(retailPosReturns)
    .where(and(eq(retailPosReturns.companyId, companyId), eq(retailPosReturns.saleId, saleId)))
    .limit(1);
  const items = await tx
    .select()
    .from(retailPosSaleItems)
    .where(and(eq(retailPosSaleItems.companyId, companyId), eq(retailPosSaleItems.saleId, saleId)))
    .orderBy(retailPosSaleItems.variantId, retailPosSaleItems.id);
  check(
    !returned && items.length > 0 && items.every((item) => toMoney(item.returnedQuantity).isZero()),
    "This sale has returns; use the Retail cancellation/return workflow instead of deleting its original voucher"
  );
  const payments = await tx
    .select()
    .from(retailPosPayments)
    .where(and(eq(retailPosPayments.companyId, companyId), eq(retailPosPayments.saleId, saleId)));
  check(
    payments.every(
      (payment) =>
        payment.paymentType === "payment" && payment.locationId === sale.locationId && payment.shiftId === sale.shiftId
    ) && payments.reduce((sum, payment) => sum.plus(toMoney(payment.amount)), new MoneyDecimal(0)).eq(sale.totalAmount),
    "This sale has refunds or its original payment records cannot be reconciled"
  );
  // A historical, closed drawer cannot silently be rewritten. For an open
  // drawer, undo its original tenders even if a different admin is deleting.
  await validateRetailShiftTx(tx, {
    companyId,
    locationId: sale.locationId,
    shiftId: sale.shiftId,
    userId: sale.createdBy,
  });
  return { companyId, saleId, sale, items };
}

/** The voucher's inventory and COGS lines must equal the sale's original cost on today's accounts. */
async function verifyOriginalRetailCostTx(
  tx: DbTransaction,
  { companyId, saleId, sale, items }: { companyId: number; saleId: number; sale: SaleRow; items: SaleItemRow[] },
  entries: VoucherEntry[],
  postedAt: Date
) {
  const [opening] = await tx
    .select()
    .from(retailInventoryOpenings)
    .where(eq(retailInventoryOpenings.companyId, companyId))
    .limit(1);
  if (opening) {
    // The opening and original voucher use the database clock. POS stores the application UTC timestamp separately.
    check(opening.appliedAt <= postedAt, "The sale predates the inventory opening; reverse through Retail POS");
  }
  const settings = await ensureRetailAccountingSettingsTx(tx, companyId, sale.locationId);
  const totalCost = items.reduce(
    (sum, item) => sum.plus(toMoney(item.quantity).times(item.unitCost)),
    new MoneyDecimal(0)
  );
  const inventoryLines = entries.filter((entry) => entry.narration === "Retail sale #" + saleId + " · inventory");
  const costLines = entries.filter((entry) => entry.narration === "Retail sale #" + saleId + " · COGS");
  const expectedCost = opening ? cents(totalCost) : new MoneyDecimal(0);
  const originalCost = inventoryLines.reduce(
    (sum, entry) => sum.plus(toMoney(entry.creditAmount).minus(toMoney(entry.debitAmount))),
    new MoneyDecimal(0)
  );
  const originalCogs = costLines.reduce(
    (sum, entry) => sum.plus(toMoney(entry.debitAmount).minus(toMoney(entry.creditAmount))),
    new MoneyDecimal(0)
  );
  check(
    originalCost.eq(expectedCost) &&
      originalCogs.eq(expectedCost) &&
      inventoryLines.every((entry) => entry.ledgerAccountId === settings.inventoryAssetLedgerAccountId) &&
      costLines.every((entry) => entry.ledgerAccountId === settings.cogsLedgerAccountId),
    "Original Retail inventory and cost-of-sales posting cannot be reconciled"
  );
  return { opening, originalCost };
}

/** Return one sold line to stock at its original unit cost; returns the valuation it restored. */
async function restoreRetailSaleItemTx(
  tx: DbTransaction,
  {
    companyId,
    saleId,
    sale,
    voucher,
    actor,
  }: {
    companyId: number;
    saleId: number;
    sale: SaleRow;
    voucher: Voucher;
    actor: VoucherRetirementActor;
  },
  item: SaleItemRow
) {
  const quantity = toMoney(item.quantity);
  const unitCost = toMoney(item.unitCost);
  check(quantity.gt(0) && unitCost.gte(0), "Invalid original Retail sale item");
  await lockInventoryRow(tx, companyId, item.variantId, sale.locationId);
  await assertNoLiveSackStockTx(tx, companyId, item.variantId, sale.locationId);
  const [stock] = await tx
    .select()
    .from(retailVariantInventory)
    .where(
      and(
        eq(retailVariantInventory.companyId, companyId),
        eq(retailVariantInventory.variantId, item.variantId),
        eq(retailVariantInventory.locationId, sale.locationId)
      )
    );
  check(stock && toMoney(stock.quantity).gte(0), "Negative or missing Retail stock needs review");
  const before = toMoney(stock.quantity);
  const beforeValue = before.times(stock.averageCost);
  const after = before.plus(quantity);
  const afterCost = beforeValue.plus(quantity.times(unitCost)).div(after).toDecimalPlaces(6);
  await tx
    .update(retailVariantInventory)
    .set({ quantity: after.toFixed(6), averageCost: afterCost.toFixed(6), updatedAt: new Date() })
    .where(and(eq(retailVariantInventory.companyId, companyId), eq(retailVariantInventory.id, stock.id)));
  await addMovement(tx, {
    companyId,
    variantId: item.variantId,
    locationId: sale.locationId,
    movementType: "cancellation",
    quantityDelta: quantity.toNumber(),
    before: before.toNumber(),
    after: after.toNumber(),
    eventKey: "retail-voucher-delete:" + voucher.id + ":" + item.id,
    referenceType: "retail_pos_sale",
    referenceId: saleId,
    createdBy: String(actor.userId),
    metadata: {
      voucherId: voucher.id,
      saleItemId: item.id,
      reason: "Voucher deleted",
      averageCostBefore: stock.averageCost,
      averageCostAfter: afterCost.toFixed(6),
    },
  });
  return after.times(afterCost).minus(beforeValue);
}

/** Void an unreturned POS sale against its original posting, not today's
 * account settings or selling price. The caller retires the original journal
 * instead of creating an extra accounting refund (which would double-reverse).
 * Refund tender rows offset the original operational payment history. */
export async function reverseRetailSaleForDeletionTx(
  tx: DbTransaction,
  voucher: Voucher,
  sourceId: string,
  entries: VoucherEntry[],
  actor: VoucherRetirementActor
): Promise<void> {
  const loaded = await loadDeletableRetailSaleTx(tx, voucher, sourceId);
  const { companyId, saleId, sale, items } = loaded;
  const { opening, originalCost } = await verifyOriginalRetailCostTx(tx, loaded, entries, voucher.createdAt);
  let restoredValue = new MoneyDecimal(0);
  for (const item of items) {
    restoredValue = restoredValue.plus(
      await restoreRetailSaleItemTx(tx, { companyId, saleId, sale, voucher, actor }, item)
    );
  }
  check(
    !opening || cents(restoredValue).eq(originalCost),
    "Restoring the original sale would leave inventory valuation out of balance"
  );
  await refundRetailPaymentsTx(tx, {
    companyId,
    saleId,
    locationId: sale.locationId,
    shiftId: sale.shiftId,
    refundAmount: toMoney(sale.totalAmount),
    idempotencyKey: "retail-voucher-delete:" + voucher.id,
    userId: String(actor.userId),
  });
  await tx
    .update(retailPosSales)
    .set({ status: "canceled", canceledAt: new Date(), updatedAt: new Date() })
    .where(and(eq(retailPosSales.companyId, companyId), eq(retailPosSales.id, saleId)));
}
