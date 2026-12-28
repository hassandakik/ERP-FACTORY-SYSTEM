/**
 * factoryIntelligenceRoutes: FactorySupplierScore endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { BALE_DAY, BALE_ELIGIBLE } from "../../services/factory-intelligence/baleSql";
import { resultRows } from "../../lib/queryResult";
import { eq, and, sql, gte, lte, isNull, ne } from "drizzle-orm";
import type { AppDb, AuthMiddleware } from "../shared/routeBoundaryTypes";

import { factoryWasteEntries, factoryContainers, factoryRawStock, factorySuppliers } from "@shared/schema";
import { plusMoney, toMoney } from "../../lib/money";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerFactorySupplierScoreRoutes(app: Express, requireAuth: AuthMiddleware, db: AppDb) {
  app.get("/api/factory/suppliers/score", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const from = req.query.from as string;
      const to = req.query.to as string;
      if (!from || !to) return res.status(400).json({ message: "from and to dates are required" });

      const rawStockEntries = await db
        .select()
        .from(factoryRawStock)
        .where(
          and(
            eq(factoryRawStock.companyId, companyId),
            isNull(factoryRawStock.deletedAt),
            sql`DATE(${factoryRawStock.offloadedAt}) >= ${from}`,
            sql`DATE(${factoryRawStock.offloadedAt}) <= ${to}`
          )
        );

      const containers = await db
        .select()
        .from(factoryContainers)
        .where(
          and(
            eq(factoryContainers.companyId, companyId),
            isNull(factoryContainers.deletedAt),
            ne(factoryContainers.status, "DELETED")
          )
        );

      const containerMap = new Map<number, (typeof containers)[number]>(containers.map((c) => [c.id, c]));

      const wasteEntries = await db
        .select()
        .from(factoryWasteEntries)
        .where(
          and(
            eq(factoryWasteEntries.companyId, companyId),
            gte(factoryWasteEntries.date, from),
            lte(factoryWasteEntries.date, to)
          )
        );

      const suppliers = await db.select().from(factorySuppliers).where(eq(factorySuppliers.companyId, companyId));

      const supplierMap = new Map<number, (typeof suppliers)[number]>(suppliers.map((s) => [s.id, s]));

      const output = await supplierOutput(db, companyId, from, to);

      const supplierStats: Record<
        number,
        {
          supplierId: number;
          supplierName: string;
          totalKg: number;
          totalCost: number;
          wasteKg: number;
          outputBales: number;
        }
      > = {};

      for (const rs of rawStockEntries) {
        const container = containerMap.get(rs.containerId);
        const supplierId = container?.supplierId;
        if (!supplierId) continue;
        if (!supplierStats[supplierId]) {
          const supplier = supplierMap.get(supplierId);
          const resolveSupplierIdNameName = () => ({
            supplierId,
            supplierName: supplier?.name || "Unknown",
            totalKg: 0,
            totalCost: 0,
            wasteKg: 0,
            outputBales: output.get(supplierId) ?? 0,
          });
          supplierStats[supplierId] = resolveSupplierIdNameName();
        }

        const kg = toMoney(rs.receivedKg).toNumber();
        const cost = kg * toMoney(rs.costPerKg).toNumber();
        supplierStats[supplierId].totalKg += kg;
        supplierStats[supplierId].totalCost += cost;
      }

      for (const w of wasteEntries) {
        if (w.supplierId && supplierStats[w.supplierId]) {
          supplierStats[w.supplierId].wasteKg = plusMoney(supplierStats[w.supplierId].wasteKg, w.kgWaste);
        }
      }

      const result = Object.values(supplierStats).map((s) => {
        const wastePct = s.totalKg > 0 ? (s.wasteKg / s.totalKg) * 100 : 0;
        const avgCostPerKg = s.totalKg > 0 ? s.totalCost / s.totalKg : 0;
        let score = 100 - wastePct * 2 - avgCostPerKg * 5 + s.outputBales * 0.5;
        score = Math.max(0, Math.min(100, score));

        return {
          supplierId: s.supplierId,
          supplierName: s.supplierName,
          totalKg: Math.round(s.totalKg * 1000) / 1000,
          wasteKg: Math.round(s.wasteKg * 1000) / 1000,
          wastePct: Math.round(wastePct * 100) / 100,
          avgCostPerKg: Math.round(avgCostPerKg * 10000) / 10000,
          outputBales: Math.round(s.outputBales * 1000) / 1000,
          score: Math.round(score * 100) / 100,
        };
      });

      result.sort((a, b) => b.score - a.score);
      res.json(result);
    } catch (error: unknown) {
      logger.error("Error fetching supplier scores:", { error: error });
      sendHttpError(res, error);
    }
  });

  // ───────────────────────────────────────────────
  // 8. Mix Optimizer
  // ───────────────────────────────────────────────
}

// Fractional bale equivalents keep the sum across suppliers equal to attributed production.
async function supplierOutput(db: AppDb, companyId: number, from: string, to: string) {
  const rows = await db.execute(sql`
 WITH production AS (
   SELECT b.mix_batch_id, COUNT(*) AS bales FROM factory_bales b
   WHERE b.company_id=${companyId} AND ${BALE_ELIGIBLE}
   AND ${BALE_DAY} BETWEEN ${from} AND ${to}
   GROUP BY b.mix_batch_id
 ), shares AS (
   SELECT COALESCE(ms.inventory_supplier_id,ms.supplier_id,c.supplier_id) AS supplier,
          p.bales*ms.weight_kg/NULLIF(SUM(ms.weight_kg) OVER(PARTITION BY ms.mix_batch_id),0) AS output
   FROM production p JOIN factory_mix_batches mb ON mb.id=p.mix_batch_id
   JOIN factory_mix_batch_sources ms ON ms.mix_batch_id=mb.id
   LEFT JOIN factory_containers c ON c.id=ms.container_id AND c.company_id=mb.company_id
   WHERE mb.company_id=${companyId} AND mb.deleted_at IS NULL
 ) SELECT supplier,SUM(output) AS bales FROM shares GROUP BY supplier`);
  return new Map(resultRows<{ supplier: number; bales: string }>(rows).map((row) => [row.supplier, Number(row.bales)]));
}
