import { collectMovementItemIds } from "./locationEvidenceTotals";
// Extracted from ./calculateHistoricalLocationInventory.ts
import { type DatabaseOrTransaction } from "../../db";
import {
  containerOffloadItems,
  containerOffloads,
  containers,
  creditNoteItems,
  inventory,
  inventoryValueMovements,
  salesItems,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  stockTransferItems,
  stockTransferVouchers,
  vouchers,
} from "@shared/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { readLegacyLinkedReceiptMovementsAfter } from "../../services/inventory/readLegacyLinkedReceiptMovementsAfter";
import { toMoney } from "../../lib/money";
import {
  applyHistoricalMovement,
  emptyHistoricalStock,
  exactMovementValue,
  type HistoricalLocationInventoryRow,
  type HistoricalStock,
} from "./inventoryHistoryHelpersExactMovementValue";

export async function collectLocationInventoryMovements(
  asOfDate: string,
  executor: DatabaseOrTransaction,
  locationId: number,
  companyId: number
) {
  const cutoffDateStr = asOfDate;

  const seedStockItemIds = new Set<number>();

  const currentInventory = await executor
    .select({
      stockItemId: inventory.stockItemId,
      quantity: inventory.quantity,
      averageRate: inventory.averageRate,
      totalValue: inventory.totalValue,
    })
    .from(inventory)
    .where(and(eq(inventory.locationId, locationId), eq(inventory.companyId, companyId)))
    .execute();

  for (const inv of currentInventory) seedStockItemIds.add(inv.stockItemId);

  const salesStockItems = await executor
    .selectDistinct({ stockItemId: salesItems.stockItemId })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.locationId, locationId), isNull(vouchers.deletedAt)))
    .execute();
  for (const item of salesStockItems) seedStockItemIds.add(item.stockItemId);

  const offloadStockItems = await executor
    .selectDistinct({ stockItemId: containerOffloadItems.stockItemId })
    .from(containerOffloadItems)
    .innerJoin(containerOffloads, eq(containerOffloadItems.offloadId, containerOffloads.id))
    .innerJoin(containers, eq(containerOffloads.containerId, containers.id))
    .where(and(eq(containers.companyId, companyId), eq(containerOffloads.locationId, locationId)))
    .execute();
  for (const item of offloadStockItems) seedStockItemIds.add(item.stockItemId);

  const adjustmentStockItems = await executor
    .selectDistinct({ stockItemId: stockAdjustmentItems.stockItemId })
    .from(stockAdjustmentItems)
    .innerJoin(stockAdjustmentVouchers, eq(stockAdjustmentItems.adjustmentId, stockAdjustmentVouchers.id))
    .innerJoin(vouchers, eq(stockAdjustmentVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(stockAdjustmentVouchers.locationId, locationId),
        isNull(vouchers.deletedAt)
      )
    )
    .execute();
  for (const item of adjustmentStockItems) seedStockItemIds.add(item.stockItemId);

  const transfersInStockItems = await executor
    .selectDistinct({ stockItemId: stockTransferItems.stockItemId })
    .from(stockTransferItems)
    .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(stockTransferVouchers.destinationLocationId, locationId),
        isNull(vouchers.deletedAt)
      )
    )
    .execute();
  for (const item of transfersInStockItems) seedStockItemIds.add(item.stockItemId);

  const transfersOutStockItems = await executor
    .selectDistinct({ stockItemId: stockTransferItems.stockItemId })
    .from(stockTransferItems)
    .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(stockTransferItems.sourceLocationId, locationId),
        isNull(vouchers.deletedAt)
      )
    )
    .execute();
  for (const item of transfersOutStockItems) seedStockItemIds.add(item.stockItemId);

  // Credit/Debit notes — the monthly-summary route's per-month buckets fold these
  // in (Credit Note = inward, Debit Note = outward), so the historical opening
  // reconstruction must seed and reverse them too or opening balances drift.
  const creditDebitNoteStockItems = await executor
    .selectDistinct({ stockItemId: creditNoteItems.stockItemId })
    .from(creditNoteItems)
    .innerJoin(vouchers, eq(creditNoteItems.voucherId, vouchers.id))
    .where(
      and(eq(vouchers.companyId, companyId), eq(creditNoteItems.locationId, locationId), isNull(vouchers.deletedAt))
    )
    .execute();
  for (const item of creditDebitNoteStockItems) seedStockItemIds.add(item.stockItemId);

  // Movements that leave no document line (quick adjustments, archive and
  // restore, location imports, cost corrections, readiness write-offs): their
  // dated evidence (inventory_value_movements, wave 15) is replayed like a
  // document line.
  const datedEvidence = await loadDatedEvidence(executor, companyId, locationId, cutoffDateStr);
  const linkedReceiptEvidence = await readLegacyLinkedReceiptMovementsAfter(executor, companyId, locationId, asOfDate);
  const evidenceAfterDate = [...datedEvidence, ...linkedReceiptEvidence];
  collectMovementItemIds(evidenceAfterDate, seedStockItemIds);

  // Posted supplier returns remove stock outside sales/credit-note documents.
  // Reverse the exact saved relief (not the supplier credit) for dated stock.
  const supplierReturns = (
    await executor.execute<{ stock_item_id: number; quantity: string; inventory_reduction_usd: string }>(sql`
    SELECT r.stock_item_id, r.quantity::text AS quantity, r.inventory_reduction_usd::text AS inventory_reduction_usd
    FROM erp_supplier_return_lines r
    JOIN vouchers v ON v.id = r.voucher_id AND v.company_id = r.company_id
    WHERE r.company_id = ${companyId} AND r.location_id = ${locationId}
      AND v.optional = false AND v.deleted_at IS NULL
      AND COALESCE(v.effective_date, v.voucher_date) > ${cutoffDateStr}::date
  `)
  ).rows;
  for (const line of supplierReturns) seedStockItemIds.add(line.stock_item_id);

  if (seedStockItemIds.size === 0)
    return { done: true as const, value: [] satisfies Awaited<Promise<HistoricalLocationInventoryRow[]>> };

  const inventoryMap = new Map<number, HistoricalStock>();
  for (const stockItemId of Array.from(seedStockItemIds)) {
    inventoryMap.set(stockItemId, emptyHistoricalStock());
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
    inventoryMap.set(inv.stockItemId, {
      quantity,
      totalValue,
      rate: calculateUnitValue(),
    });
  }

  for (const line of supplierReturns) {
    applyHistoricalMovement(
      inventoryMap,
      line.stock_item_id,
      toMoney(line.quantity),
      toMoney(line.inventory_reduction_usd)
    );
  }

  const salesAfterDate = await executor
    .select({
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
        eq(vouchers.locationId, locationId),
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
    const resolveValue = () => sale.valueMoved == null
      ? exactMovementValue(sale.totalCost, qty, toMoney(sale.costPrice))
      : toMoney(sale.valueMoved);
    const value =
      resolveValue();
    applyHistoricalMovement(inventoryMap, sale.stockItemId, qty, value);
  }
  const adjustmentsAfterDate = await loadAdjustmentsAfterDate(executor, companyId, locationId, cutoffDateStr);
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
    const resolveQty = () => inward ? rawQty.abs() : rawQty.abs().negated();
    const qty = resolveQty();
    const absoluteValue = exactMovementValue(adj.totalAmount, qty, toMoney(adj.rate), adj.valueMoved);
    const resolveSignedValue = () => inward ? absoluteValue : absoluteValue.negated();
    const signedValue = resolveSignedValue();
    applyHistoricalMovement(inventoryMap, adj.stockItemId, qty.negated(), signedValue.negated());
  }
  return {
    done: false as const,
    cutoffDateStr,
    currentInventory,
    evidenceAfterDate,
    inventoryMap,
    adjustmentsAfterDate,
  };
}
async function loadDatedEvidence(
  executor: DatabaseOrTransaction,
  companyId: number,
  locationId: number,
  cutoffDateStr: string
) {
  return await executor
    .select({
      stockItemId: inventoryValueMovements.stockItemId,
      quantityDelta: inventoryValueMovements.quantityDelta,
      valueDelta: inventoryValueMovements.valueDelta,
    })
    .from(inventoryValueMovements)
    .where(
      and(
        eq(inventoryValueMovements.companyId, companyId),
        eq(inventoryValueMovements.locationId, locationId),
        sql`${inventoryValueMovements.stockItemId} IS NOT NULL`,
        sql`${inventoryValueMovements.movementDate} > ${cutoffDateStr}::date`
      )
    )
    .execute();
}

async function loadAdjustmentsAfterDate(
  executor: DatabaseOrTransaction,
  companyId: number,
  locationId: number,
  cutoffDateStr: string
) {
  return await executor
    .select({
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
        eq(stockAdjustmentVouchers.locationId, locationId),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) > ${cutoffDateStr}`
      )
    )
    .execute();
}
