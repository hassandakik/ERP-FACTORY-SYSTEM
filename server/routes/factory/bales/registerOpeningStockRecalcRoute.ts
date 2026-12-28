// Extracted from ./balesImportRoutes.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db, type DatabaseOrTransaction } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryContainers, factoryRawStock, factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import { registerSupplierAndRawStockImportRoutes } from "./registerSupplierAndRawStockImportRoutes";
import { registerBaleImportBatchRoutes } from "./registerBaleImportBatchRoutes";
import { validateRequest } from "../../../lib/validateRequest";
import { recalcOpeningInput } from "./balesImportRoutesSchemas";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { setFactoryRawStockUsedKg } from "../../../services/factory/factory-stock-writes/factoryRawStockWrites";

/** Opening-balance rows grouped by supplier, in their original order; rows without a supplier are skipped. */
function groupBySupplier<T extends { supplierId: number | null }>(rows: T[]): Map<number, T[]> {
  const bySupplier = new Map<number, T[]>();
  for (const r of rows) {
    if (r.supplierId == null) continue;
    const supplierRows = bySupplier.get(r.supplierId);
    if (supplierRows) supplierRows.push(r);
    else bySupplier.set(r.supplierId, [r]);
  }
  return bySupplier;
}

export function registerOpeningStockRecalcRoute(app: Express) {
  registerSupplierAndRawStockImportRoutes(app);
  registerBaleImportBatchRoutes(app);

  // ── Opening Raw Stock Recalc Helper ────────────────────────────────────────
  // Allocation rule: for each supplierId, sum all factory_mix_batch_sources.weightKg
  // attributed to that supplier, then FIFO-allocate against that supplier's OPENING_BALANCE
  // factory_raw_stock records (ordered by offloadedAt ASC, id ASC).
  // Idempotent: resets usedKg to 0 on all OB records before recalculating.
  // Only OB raw stock (containers with status='OPENING_BALANCE') is touched.
  // Non-OB (container offload) raw stock is never modified.
  async function recalcOpeningStockUsage(
    companyId: number,
    executor: DatabaseOrTransaction = db
  ): Promise<{ suppliersProcessed: number; totalAllocatedKg: number; unmatchedKg: number }> {
    const obRawStocks = await executor
      .select({
        id: factoryRawStock.id,
        receivedKg: factoryRawStock.receivedKg,
        supplierId: factoryContainers.supplierId,
        offloadedAt: factoryRawStock.offloadedAt,
      })
      .from(factoryRawStock)
      .innerJoin(factoryContainers, eq(factoryRawStock.containerId, factoryContainers.id))
      .where(and(eq(factoryRawStock.companyId, companyId), eq(factoryContainers.status, "OPENING_BALANCE")))
      .orderBy(factoryRawStock.offloadedAt, factoryRawStock.id);

    if (obRawStocks.length === 0) return { suppliersProcessed: 0, totalAllocatedKg: 0, unmatchedKg: 0 };

    const obIds = obRawStocks.map((r) => r.id);
    await setFactoryRawStockUsedKg(executor, { companyId, rawStockIds: obIds }, "0");

    const consumed = await executor
      .select({
        supplierId: factoryMixBatchSources.supplierId,
        totalKg: sql<string>`COALESCE(SUM(${factoryMixBatchSources.weightKg}), '0')`,
      })
      .from(factoryMixBatchSources)
      .innerJoin(factoryMixBatches, eq(factoryMixBatchSources.mixBatchId, factoryMixBatches.id))
      .where(and(eq(factoryMixBatches.companyId, companyId), sql`${factoryMixBatchSources.supplierId} IS NOT NULL`))
      .groupBy(factoryMixBatchSources.supplierId);

    const consumedBySupplier = new Map<number, number>();
    for (const row of consumed) {
      if (row.supplierId != null) {
        consumedBySupplier.set(row.supplierId, toMoney(row.totalKg).toNumber());
      }
    }

    const obBySupplier = groupBySupplier(obRawStocks);

    let totalAllocatedKg = 0;
    let unmatchedKg = 0;
    const suppliersProcessed = consumedBySupplier.size;

    for (const [supplierId, totalConsumed] of consumedBySupplier) {
      const records = obBySupplier.get(supplierId) || [];
      let remaining = totalConsumed;

      for (const rec of records) {
        if (remaining <= 0.001) break;
        const cap = toMoney(rec.receivedKg as string).toNumber();
        const deduct = Math.min(remaining, cap);
        await setFactoryRawStockUsedKg(executor, { companyId, rawStockIds: [rec.id] }, deduct.toFixed(3));
        remaining -= deduct;
        totalAllocatedKg += deduct;
      }

      if (remaining > 0.001) unmatchedKg += remaining;
    }

    return { suppliersProcessed, totalAllocatedKg, unmatchedKg };
  }

  app.post(
    "/api/factory/raw-stock/recalc-opening",
    requireAuth,
    validateRequest(recalcOpeningInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const stats = await recalcOpeningStockUsage(companyId);
        res.json(stats);
      } catch (error: unknown) {
        logger.error("Error recalculating opening stock:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
  return { recalcOpeningStockUsage };
}
