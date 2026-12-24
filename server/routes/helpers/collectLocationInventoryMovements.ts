// Extracted from ./calculateHistoricalLocationInventory.ts
import { type DatabaseOrTransaction } from "../../db";
import {
  inventoryValueMovements,
  salesItems,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  vouchers,
} from "@shared/schema";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { readLegacyLinkedReceiptMovementsAfter } from "../../services/inventory/readLegacyLinkedReceiptMovementsAfter";
import { toMoney } from "../../lib/money";
import {
  applyLocationMovement,
  emptyHistoricalStock,
  exactMovementValue,
  type LocationStock,
} from "./inventoryHistoryHelpersExactMovementValue";
import {
  addSeed,
  seedLocationStockItems,
  type LocationItemSeeds,
} from "../../services/inventory/stock-valuation/seedLocationStockItems";

export async function collectLocationInventoryMovements(
  asOfDate: string,
  executor: DatabaseOrTransaction,
  locationIds: number[],
  companyId: number,
  includeIdleItems: boolean
) {
  const cutoffDateStr = asOfDate;

  const seeds: LocationItemSeeds = new Map(locationIds.map((id) => [id, new Set<number>()]));

  const currentInventory = await seedLocationStockItems(executor, companyId, locationIds, seeds, includeIdleItems);

  // Movements that leave no document line (quick adjustments, archive and
  // restore, location imports, cost corrections, readiness write-offs): their
  // dated evidence (inventory_value_movements, wave 15) is replayed like a
  // document line.
  const datedEvidence = await loadDatedEvidence(executor, companyId, locationIds, cutoffDateStr);
  const linkedReceiptEvidence = await readLegacyLinkedReceiptMovementsAfter(executor, companyId, locationIds, asOfDate);
  const evidenceAfterDate = [...datedEvidence, ...linkedReceiptEvidence];
  for (const movement of evidenceAfterDate) addSeed(seeds, movement.locationId, movement.stockItemId);

  // Posted supplier returns remove stock outside sales/credit-note documents.
  // Reverse the exact saved relief (not the supplier credit) for dated stock.
  const supplierReturns = (
    await executor.execute<{
      location_id: number;
      stock_item_id: number;
      quantity: string;
      inventory_reduction_usd: string;
    }>(sql`
    SELECT r.location_id, r.stock_item_id, r.quantity::text AS quantity, r.inventory_reduction_usd::text AS inventory_reduction_usd
    FROM erp_supplier_return_lines r
    JOIN vouchers v ON v.id = r.voucher_id AND v.company_id = r.company_id
    WHERE r.company_id = ${companyId} AND r.location_id IN ${locationIds}
      AND v.optional = false AND v.deleted_at IS NULL
      AND COALESCE(v.effective_date, v.voucher_date) > ${cutoffDateStr}::date
  `)
  ).rows;
  for (const line of supplierReturns) addSeed(seeds, line.location_id, line.stock_item_id);

  const stock: LocationStock = new Map();
  for (const [locationId, stockItemIds] of seeds) {
    stock.set(locationId, new Map(Array.from(stockItemIds, (id) => [id, emptyHistoricalStock()])));
  }

  // Seed the backward reconstruction from the exact stored asset value, as
  // stored: a short row's negative value (the negative-stock policy) is part
  // of the sub-ledger and is replayed like any other. The average_rate is
  // cost memory only and never regenerates value (wave 11).
  for (const inv of currentInventory) {
    const quantity = toMoney(inv.quantity);
    const totalValue = toMoney(inv.totalValue);
    const calculateUnitValue = () =>
      quantity.gt(0) && totalValue.gt(0)
        ? totalValue.dividedBy(quantity).toNumber()
        : Math.max(toMoney(inv.averageRate).toNumber(), 0);
    stock.get(inv.locationId)?.set(inv.stockItemId, {
      quantity,
      totalValue,
      rate: calculateUnitValue(),
    });
  }

  for (const line of supplierReturns) {
    applyLocationMovement(
      stock,
      line.location_id,
      line.stock_item_id,
      toMoney(line.quantity),
      toMoney(line.inventory_reduction_usd)
    );
  }

  const salesAfterDate = await executor
    .select({
      locationId: vouchers.locationId,
      stockItemId: salesItems.stockItemId,
      quantity: salesItems.quantity,
      costPrice: salesItems.costPrice,
      totalCost: salesItems.totalCost,
      valueMoved: salesItems.valueMoved,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        inArray(vouchers.locationId, locationIds),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) > ${cutoffDateStr}`
      )
    )
    .execute();

  for (const sale of salesAfterDate) {
    const qty = toMoney(sale.quantity);
    // The persisted relief is the signed change in the cost subledger.
    // A negative relief (legacy valuation anomaly) must not become a
    // positive issue merely because the reader takes an absolute value.
    const resolveValue = () =>
      sale.valueMoved == null
        ? exactMovementValue(sale.totalCost, qty, toMoney(sale.costPrice))
        : toMoney(sale.valueMoved);
    const value = resolveValue();
    applyLocationMovement(stock, sale.locationId, sale.stockItemId, qty, value);
  }
  const adjustmentsAfterDate = await loadAdjustmentsAfterDate(executor, companyId, locationIds, cutoffDateStr);
  for (const adj of adjustmentsAfterDate) {
    // The line's direction is the writer's: a Production receives, a
    // Consumption issues (its quantity is stored as entered, unsigned), and a
    // Mixed line moves by the sign of its quantity. Reverse both quantity and
    // the exact stored line value in that direction so historical value is not
    // reconstructed from the rounded rate.
    const rawQty = toMoney(adj.quantity);
    const adjustmentType = (adj.adjustmentType ?? "").trim().toLowerCase();
    const isProductionAdjustment = () =>
      adjustmentType === "production" || (adjustmentType !== "consumption" && !rawQty.lessThan(0));
    const inward = isProductionAdjustment();
    const resolveQty = () => (inward ? rawQty.abs() : rawQty.abs().negated());
    const qty = resolveQty();
    const absoluteValue = exactMovementValue(adj.totalAmount, qty, toMoney(adj.rate), adj.valueMoved);
    const resolveSignedValue = () => (inward ? absoluteValue : absoluteValue.negated());
    const signedValue = resolveSignedValue();
    applyLocationMovement(stock, adj.locationId, adj.stockItemId, qty.negated(), signedValue.negated());
  }
  return {
    cutoffDateStr,
    currentInventory,
    evidenceAfterDate,
    stock,
    adjustmentsAfterDate,
  };
}
async function loadDatedEvidence(
  executor: DatabaseOrTransaction,
  companyId: number,
  locationIds: number[],
  cutoffDateStr: string
) {
  return await executor
    .select({
      locationId: inventoryValueMovements.locationId,
      stockItemId: inventoryValueMovements.stockItemId,
      quantityDelta: inventoryValueMovements.quantityDelta,
      valueDelta: inventoryValueMovements.valueDelta,
    })
    .from(inventoryValueMovements)
    .where(
      and(
        eq(inventoryValueMovements.companyId, companyId),
        inArray(inventoryValueMovements.locationId, locationIds),
        sql`${inventoryValueMovements.stockItemId} IS NOT NULL`,
        sql`${inventoryValueMovements.movementDate} > ${cutoffDateStr}::date`
      )
    )
    .execute();
}

async function loadAdjustmentsAfterDate(
  executor: DatabaseOrTransaction,
  companyId: number,
  locationIds: number[],
  cutoffDateStr: string
) {
  return await executor
    .select({
      locationId: stockAdjustmentVouchers.locationId,
      stockItemId: stockAdjustmentItems.stockItemId,
      quantity: stockAdjustmentItems.quantity,
      rate: stockAdjustmentItems.rate,
      totalAmount: stockAdjustmentItems.totalAmount,
      valueMoved: stockAdjustmentItems.valueMoved,
      adjustmentType: stockAdjustmentVouchers.adjustmentType,
    })
    .from(stockAdjustmentItems)
    .innerJoin(stockAdjustmentVouchers, eq(stockAdjustmentItems.adjustmentId, stockAdjustmentVouchers.id))
    .innerJoin(vouchers, eq(stockAdjustmentVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        inArray(stockAdjustmentVouchers.locationId, locationIds),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) > ${cutoffDateStr}`
      )
    )
    .execute();
}
