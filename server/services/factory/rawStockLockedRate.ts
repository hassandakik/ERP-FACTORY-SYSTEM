import { eq, and, sql, isNull } from "drizzle-orm";
import { remainingRawStock, replayStockQuery } from "./manualRawStock";
import { firstRow } from "../../lib/queryResult";
import Decimal from "decimal.js";
import { factorySuppliers, factoryMixBatchSources, factoryMixBatches } from "@shared/schema";
import { getStableSupplierCost } from "./rawStockStableCost";
import { db as sharedDb } from "../../db";
import { calculateMovingAverageRate, formatFactoryLockedRate } from "./costing-engine/factoryCostingEngine";
import type { DatabaseOrTransaction } from "../../db";
import { lineAmount, toMoney } from "../../lib/money";

/**
 * Authoritative supplier raw-material quantity. This is the same quantity shown by
 * the Raw Materials API and used by the moving-average offload formula.
 */
export async function getAuthoritativeSupplierRemainingKg(
  tx: DatabaseOrTransaction,
  companyId: number,
  supplierId: number
): Promise<number> {
  const row = firstRow<{ kg: string }>(await tx.execute(remainingRawStock(companyId, supplierId)));
  return new Decimal(row?.kg ?? 0).toNumber();
}

type RawSqlExecutor = {
  query(text: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
};

/** Executor-aware quantity helper used inside the serializable replay transaction. */
export async function getAuthoritativeSupplierRemainingKgWithExecutor(
  executor: RawSqlExecutor,
  companyId: number,
  supplierId: number
): Promise<number> {
  const { sql: query, params } = replayStockQuery(companyId, supplierId);
  const { rows } = await executor.query(query, params);
  return new Decimal(String(rows[0]?.kg ?? 0)).toNumber();
}

/**
 * Read the persisted locked supplier rate. A legacy NULL value is derived once from
 * the stable historical receipt cost and persisted; subsequent reads remain stable.
 */
export async function getLockedSupplierRate(
  tx: DatabaseOrTransaction,
  companyId: number,
  supplierId: number,
  opts: { forUpdate?: boolean } = {}
): Promise<number> {
  const query = tx
    .select({
      id: factorySuppliers.id,
      currentRawMaterialCostPerKgUsd: factorySuppliers.currentRawMaterialCostPerKgUsd,
    })
    .from(factorySuppliers)
    .where(and(eq(factorySuppliers.id, supplierId), eq(factorySuppliers.companyId, companyId)));

  const [supplier] = await (opts.forUpdate ? query.for("update") : query);
  if (!supplier) return 0;

  const existing = supplier.currentRawMaterialCostPerKgUsd;
  if (existing !== null && existing !== undefined) {
    return new Decimal(existing || 0).toNumber();
  }

  const { costPerKgUsd } = await getStableSupplierCost(tx, companyId, supplierId);
  if (costPerKgUsd > 0) {
    await tx
      .update(factorySuppliers)
      .set({ currentRawMaterialCostPerKgUsd: formatFactoryLockedRate(costPerKgUsd) })
      .where(and(eq(factorySuppliers.id, supplierId), eq(factorySuppliers.companyId, companyId)));
  }
  return costPerKgUsd;
}

/** Pure read-only variant: never performs the legacy lazy-backfill write. */
export async function getLockedSupplierRateReadOnly(
  tx: DatabaseOrTransaction,
  companyId: number,
  supplierId: number
): Promise<{ rate: number; wasBackfilled: boolean }> {
  const [supplier] = await tx
    .select({ currentRawMaterialCostPerKgUsd: factorySuppliers.currentRawMaterialCostPerKgUsd })
    .from(factorySuppliers)
    .where(and(eq(factorySuppliers.id, supplierId), eq(factorySuppliers.companyId, companyId)));
  if (!supplier) return { rate: 0, wasBackfilled: false };

  const existing = supplier.currentRawMaterialCostPerKgUsd;
  if (existing !== null && existing !== undefined) {
    return { rate: new Decimal(existing || 0).toNumber(), wasBackfilled: false };
  }

  const { costPerKgUsd } = await getStableSupplierCost(tx, companyId, supplierId);
  return { rate: costPerKgUsd, wasBackfilled: false };
}

export interface LockedRateDiagnosticRow {
  companyId: number;
  supplierId: number;
  supplierName: string;
  persistedLockedRate: number | null;
  rawMaterialsDisplayedRate: number;
  mixBatchDialogRate: number;
  remainingKg: number;
  reservedKg: number;
  freeKg: number;
  displayedValue: string;
  expectedValue: string;
  difference: string;
  backfillRequired: boolean;
}

/** Shared read-only locked-rate reconciliation used by diagnostics and UI. */
export async function getLockedRateDiagnosticsForCompany(companyId: number): Promise<LockedRateDiagnosticRow[]> {
  const db = sharedDb;
  const suppliers = await db
    .select({
      id: factorySuppliers.id,
      name: factorySuppliers.name,
      currentRawMaterialCostPerKgUsd: factorySuppliers.currentRawMaterialCostPerKgUsd,
    })
    .from(factorySuppliers)
    .where(eq(factorySuppliers.companyId, companyId));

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

  const reservedBySupplierId = new Map<number, number>();
  for (const row of reservedRows) {
    if (row.supplierId) {
      reservedBySupplierId.set(row.supplierId, toMoney(row.reservedKg as string).toNumber());
    }
  }

  return db.transaction(async (tx) => {
    const rows: LockedRateDiagnosticRow[] = [];
    for (const supplier of suppliers) {
      const persistedRaw = supplier.currentRawMaterialCostPerKgUsd;
      const persistedLockedRate =
        persistedRaw !== null && persistedRaw !== undefined ? toMoney(persistedRaw as string).toNumber() : null;
      const { rate } = await getLockedSupplierRateReadOnly(tx, companyId, supplier.id);
      const remainingKg = await getAuthoritativeSupplierRemainingKg(tx, companyId, supplier.id);
      const reservedKg = reservedBySupplierId.get(supplier.id) || 0;
      // Below zero when mixes used material before its container was offloaded.
      const displayedValue = lineAmount(remainingKg, rate);
      const expectedValue = lineAmount(remainingKg, persistedLockedRate);

      rows.push({
        companyId,
        supplierId: supplier.id,
        supplierName: supplier.name,
        persistedLockedRate,
        rawMaterialsDisplayedRate: rate,
        mixBatchDialogRate: rate,
        remainingKg,
        reservedKg,
        freeKg: remainingKg,
        displayedValue: displayedValue.toFixed(2),
        expectedValue: expectedValue.toFixed(2),
        difference: displayedValue.minus(expectedValue).toFixed(2),
        backfillRequired: persistedLockedRate === null,
      });
    }
    return rows;
  });
}

/**
 * Apply the remaining-stock moving average immediately before inserting a new
 * supplier receipt. Fully consumed historical stock never re-enters the average.
 */
export async function applyOffloadMovingAverage(
  tx: DatabaseOrTransaction,
  params: {
    companyId: number;
    supplierId: number;
    newReceivedKg: number;
    newContainerLandedCostPerKgUsd: number;
  }
): Promise<{ oldRemainingKg: number; oldLockedRate: number; newLockedRate: number }> {
  const { companyId, supplierId, newReceivedKg, newContainerLandedCostPerKgUsd } = params;
  const oldLockedRate = await getLockedSupplierRate(tx, companyId, supplierId, {
    forUpdate: true,
  });
  const oldRemainingKg = Math.max(0, await getAuthoritativeSupplierRemainingKg(tx, companyId, supplierId));
  const newLockedRate = calculateMovingAverageRate({
    existingQuantityKg: oldRemainingKg,
    existingRatePerKg: oldLockedRate,
    incomingQuantityKg: newReceivedKg,
    incomingRatePerKg: newContainerLandedCostPerKgUsd,
  });

  await tx
    .update(factorySuppliers)
    .set({
      currentRawMaterialCostPerKgUsd: formatFactoryLockedRate(newLockedRate),
      updatedAt: new Date(),
    })
    .where(and(eq(factorySuppliers.id, supplierId), eq(factorySuppliers.companyId, companyId)));

  return { oldRemainingKg, oldLockedRate, newLockedRate: newLockedRate.toNumber() };
}

export const FACTORY_SUPPLIER_LOCKED_RATE_BACKFILL_MIGRATION_KEY =
  "factory-supplier-locked-raw-material-rate-backfill-v1";

/** Bare legacy backfill used by the existing migration test suite. */
export const FACTORY_SUPPLIER_LOCKED_RATE_BACKFILL_SQL = `
  UPDATE factory_suppliers fs
  SET current_raw_material_cost_per_kg_usd = sub.rate
  FROM (
    SELECT
      c.supplier_id AS supplier_id,
      SUM(rs.received_kg * COALESCE(rs.cost_per_kg_usd, rs.cost_per_kg)) / SUM(rs.received_kg) AS rate
    FROM factory_raw_stock rs
    INNER JOIN factory_containers c ON c.id = rs.container_id
    WHERE rs.deleted_at IS NULL
      AND c.deleted_at IS NULL
      AND c.status != 'DELETED'
      AND c.supplier_id IS NOT NULL
      AND rs.received_kg > 0
    GROUP BY c.supplier_id
    HAVING SUM(rs.received_kg) > 0
  ) sub
  WHERE fs.id = sub.supplier_id
    AND fs.current_raw_material_cost_per_kg_usd IS NULL
`;
