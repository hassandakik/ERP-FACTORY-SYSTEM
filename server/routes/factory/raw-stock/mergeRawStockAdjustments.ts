import { manualUsage } from "../../../services/factory/manualRawStock";
import type { SupplierStock } from "./rawStockReceiptRoutesTypes";
// Extracted from ./registerRawStockListRoute.ts
import { db } from "../../../db";
import {
  factoryMixBatches,
  factoryMixBatchSources,
  factoryRawMaterialAdjustments,
  factorySuppliers,
} from "@shared/schema";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { ZERO, amountOrZero, drawDown } from "./rawStockReceiptRoutesTypes";
import type { loadRawStockSupplierMap } from "./loadRawStockSupplierMap";

/** Names of the adjusted suppliers that have no received-stock row to take the name from. */
async function loadAdjustedSupplierNames(
  companyId: number,
  adjustments: (typeof factoryRawMaterialAdjustments.$inferSelect)[],
  supplierMap: Map<string, SupplierStock>
): Promise<Map<number, string>> {
  const missing = adjustments.flatMap(({ type, supplierId }) =>
    type !== "DEDUCT" && supplierId && !supplierMap.has(`supplier-${supplierId}`) ? [supplierId] : []
  );
  if (missing.length === 0) return new Map();
  const suppliers = await db
    .select({ id: factorySuppliers.id, name: factorySuppliers.name })
    .from(factorySuppliers)
    .where(and(inArray(factorySuppliers.id, [...new Set(missing)]), eq(factorySuppliers.companyId, companyId)));
  return new Map(suppliers.map((supplier) => [supplier.id, supplier.name]));
}

export async function mergeRawStockAdjustments({
  companyId,
  supplierMap,
  supplierCategoryMap,
}: Pick<
  Extract<Awaited<ReturnType<typeof loadRawStockSupplierMap>>, { done: false }>,
  "companyId" | "supplierMap" | "supplierCategoryMap" | "results"
>) {
  // Fetch manual adjustments and merge into supplierMap
  const adjustments = await db
    .select()
    .from(factoryRawMaterialAdjustments)
    .where(
      and(eq(factoryRawMaterialAdjustments.companyId, companyId), isNull(factoryRawMaterialAdjustments.deletedAt))
    );

  const supplierNames = await loadAdjustedSupplierNames(companyId, adjustments, supplierMap);

  for (const adj of adjustments) {
    if (adj.type === "DEDUCT") continue; // DEDUCT is history-only; receivedKg on rows already reduced
    const kg = amountOrZero(adj.kg);
    const costPerKgAdj = amountOrZero(adj.costPerKg);
    const isAdd = adj.type === "ADD";
    let key: string;
    let supplierName: string;
    let supplierId: number | null = null;
    if (adj.supplierId) {
      supplierId = adj.supplierId;
      // Use the same unified supplier key (matches container key generation above)
      key = `supplier-${adj.supplierId}`;
      const anyEntry = supplierMap.get(key);
      if (anyEntry) {
        supplierName = anyEntry.supplierName;
      } else {
        supplierName = supplierNames.get(adj.supplierId) || `Supplier #${adj.supplierId}`;
      }
    } else {
      // Standalone manual material (no supplier)
      supplierName = adj.materialLabel || "Manual Stock";
      key = `MANUAL__${supplierName}`;
    }

    const existing = supplierMap.get(key);

    mergeAdjustment();

    // Track adjustment IDs on existing MANUAL entries too
    const entry = supplierMap.get(key);

    attachAdjustmentIds();

    function attachAdjustmentIds() {
      if (entry) {
        if (entry.sourceType === "MANUAL") {
          entry._adjustmentIds = entry._adjustmentIds || [];
          if (!entry._adjustmentIds.includes(adj.id)) entry._adjustmentIds.push(adj.id);
        }
      }
    }

    function mergeAdjustment() {
      if (existing) {
        if (isAdd) {
          // ADD is a quantity-only movement — for a REAL supplier its cost is already
          // forced server-side to equal the locked rate (see rawStockAdjRoutes.ts), so
          // it must never shift the displayed rate here; only the received-kg pool
          // grows (feeds freeKg). Value is derived later from freeKg × locked rate for
          // real suppliers. Standalone MANUAL materials (no supplierId) aren't tied to
          // a locked rate, so they keep their own blended-average tracking.
          existing._totalReceived = existing._totalReceived.plus(kg);
          if (!supplierId) {
            applyUnassignedCost(existing, kg, costPerKgAdj);
          }
        } else {
          // Manual usage isn't tied to a specific container/source, so it draws down
          // the supplier's remaining stock at that stock's current blended cost/kg —
          // the best available attribution without a specific source reference.
          drawDown(existing, kg);
        }
      } else {
        const indexAdjustments = () => {
          const adjCatInfo = supplierId
            ? supplierCategoryMap.get(supplierId) || { categoryId: null, categoryName: null }
            : { categoryId: null, categoryName: null };
          supplierMap.set(key, {
            supplierName,
            supplierId,
            categoryId: adjCatInfo.categoryId,
            categoryName: adjCatInfo.categoryName,
            sourceType: "MANUAL",
            currencyCode: adj.currencyCode || "USD",
            _totalReceived: isAdd ? kg : ZERO,
            _totalUsed: isAdd ? ZERO : kg,
            _avgCostPerKg: costPerKgAdj,
            _avgCostPerKgUsd: costPerKgAdj,
            _remainingValueLocal: isAdd ? kg.times(costPerKgAdj) : ZERO,
            _remainingValueUsd: isAdd ? kg.times(costPerKgAdj) : ZERO,
            lastOffloaded: adj.createdAt,
            _adjustmentIds: [adj.id],
          });
        };
        indexAdjustments();
      }
    }
  }

  const reservedRows = await db
    .select({
      supplierId: factoryMixBatchSources.supplierId,
      reservedKg: sql<string>`SUM(${factoryMixBatchSources.weightKg})`,
    })
    .from(factoryMixBatchSources)
    .innerJoin(factoryMixBatches, eq(factoryMixBatchSources.mixBatchId, factoryMixBatches.id))
    .where(
      and(
        eq(factoryMixBatches.companyId, companyId),
        sql`${factoryMixBatchSources.supplierId} IS NOT NULL`,
        sql`${factoryMixBatches.status} NOT IN ('CLOSED', 'COMPLETED')`,
        isNull(factoryMixBatches.deletedAt)
      )
    )
    .groupBy(factoryMixBatchSources.supplierId);

  // Consumed value per supplier — the sum of what each mix-batch source was ACTUALLY
  // recorded at when it was created/edited (already the supplier's locked rate at
  // that moment, per the fixes above), across every batch regardless of status. This
  // is the only correct "Total Used Value": a single global blended mix-batch rate
  // multiplied by total used kg is unreliable once suppliers/batches have different
  // rates, since it attributes every kg to a rate it may never have actually cost.
  // Exclude soft-deleted/reversed batches — once a batch is deleted its sources no
  // longer contribute to "used" stock, so they must not still count toward Total
  // Used Value (the corresponding usedKg was already restored by the delete route).
  const usedValueRows = await db
    .select({
      supplierId: factoryMixBatchSources.supplierId,
      usedValueUsd: sql<string>`SUM(${factoryMixBatchSources.totalCost})`,
    })
    .from(factoryMixBatchSources)
    .innerJoin(factoryMixBatches, eq(factoryMixBatchSources.mixBatchId, factoryMixBatches.id))
    .where(
      and(
        eq(factoryMixBatches.companyId, companyId),
        sql`${factoryMixBatchSources.supplierId} IS NOT NULL`,
        isNull(factoryMixBatches.deletedAt)
      )
    )
    .groupBy(factoryMixBatchSources.supplierId);
  const usedValueBySupplierId = new Map<number, Decimal>();
  const reservedBySupplierId = groupReservedStock(usedValueRows, usedValueBySupplierId, reservedRows);

  for (const row of await manualUsage(db, companyId)) {
    const entry = supplierMap.get(`supplier-${row.supplier_id}`);
    if (entry) drawDown(entry, amountOrZero(row.consumed_kg));
  }
  return { usedValueBySupplierId, reservedBySupplierId };
}

function groupReservedStock(
  usedValueRows: { supplierId: number | null; usedValueUsd: string }[],
  usedValueBySupplierId: Map<number, Decimal>,
  reservedRows: { supplierId: number | null; reservedKg: string }[]
) {
  for (const r of usedValueRows) {
    if (r.supplierId) usedValueBySupplierId.set(r.supplierId, amountOrZero(r.usedValueUsd));
  }

  const reservedBySupplierId = new Map<number, Decimal>();
  for (const r of reservedRows) {
    if (r.supplierId) reservedBySupplierId.set(r.supplierId, amountOrZero(r.reservedKg));
  }
  return reservedBySupplierId;
}

function applyUnassignedCost(existing: SupplierStock, kg: Decimal, costPerKgAdj: Decimal) {
  const prevCost = existing._totalReceived.minus(kg).times(existing._avgCostPerKg);
  const newCost = kg.times(costPerKgAdj);
  existing._avgCostPerKg = existing._totalReceived.gt(0) ? prevCost.plus(newCost).div(existing._totalReceived) : ZERO;
  existing._avgCostPerKgUsd = existing._avgCostPerKg;
  existing._remainingValueLocal = existing._remainingValueLocal.plus(newCost);
  existing._remainingValueUsd = existing._remainingValueUsd.plus(newCost);
}
