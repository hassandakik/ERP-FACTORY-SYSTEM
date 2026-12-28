/**
 * factoryIntelligenceRoutes: FactoryKpi endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import type { Database } from "../../db";
import type { Express, Request, Response, RequestHandler } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { plusMoney, toMoney } from "../../lib/money";
import { PRODUCTION_EXCLUDED_STATUSES } from "../../services/factory/productionBaleScope";
import { eq, and, sql, gte, lte, isNull, notInArray, inArray } from "drizzle-orm";

import {
  factoryWasteEntries,
  factoryBales,
  factoryMixBatches,
  factoryMixBatchSources,
  factoryWorkers,
} from "@shared/schema";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

type FactoryBale = typeof factoryBales.$inferSelect;

/** Bales produced, kg pressed and waste kg per day, in date order. */
function summarizeDailyKpis(bales: FactoryBale[], wasteEntries: (typeof factoryWasteEntries.$inferSelect)[]) {
  const dailyMap: Record<string, { balesProduced: number; kgPressed: number; wasteKg: number }> = {};

  for (const bale of bales) {
    const d = bale.finalizedAt ? new Date(bale.finalizedAt).toISOString().split("T")[0] : null;
    if (!d) continue;
    if (!dailyMap[d]) dailyMap[d] = { balesProduced: 0, kgPressed: 0, wasteKg: 0 };
    dailyMap[d].balesProduced++;
    dailyMap[d].kgPressed = plusMoney(dailyMap[d].kgPressed, bale.weightKg);
  }

  for (const w of wasteEntries) {
    const d = w.date;
    if (!d) continue;
    if (!dailyMap[d]) dailyMap[d] = { balesProduced: 0, kgPressed: 0, wasteKg: 0 };
    dailyMap[d].wasteKg = plusMoney(dailyMap[d].wasteKg, w.kgWaste);
  }

  return Object.entries(dailyMap)
    .map(([date, data]) => ({ date, ...data }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Input kg, output bales and kg, and waste of one mix batch. */
function summarizeMixKpi(
  mix: typeof factoryMixBatches.$inferSelect,
  sources: (typeof factoryMixBatchSources.$inferSelect)[],
  bales: FactoryBale[],
  wasteKg: number
) {
  const mixSources = sources.filter((s) => s.mixBatchId === mix.id);
  const totalInputKg = mixSources.reduce((s: number, src) => plusMoney(s, src.weightKg), 0);

  const mixBales = bales.filter((b) => b.mixBatchId === mix.id);
  const outputBalesCount = mixBales.length;
  const totalOutputKg = mixBales.reduce((s: number, b) => plusMoney(s, b.weightKg), 0);

  const wastePct = totalInputKg > 0 ? (wasteKg / totalInputKg) * 100 : 0;

  return {
    mixBatchId: mix.id,
    batchCode: mix.batchCode,
    name: mix.name,
    totalInputKg,
    outputBalesCount,
    totalOutputKg,
    wasteKg,
    unaccountedKg: toMoney(totalInputKg).minus(totalOutputKg).minus(wasteKg).toNumber(),
    wastePct: Math.round(wastePct * 100) / 100,
  };
}

export function registerFactoryKpiRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  app.get("/api/factory/kpis/daily", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const from = req.query.from as string;
      const to = req.query.to as string;
      if (!from || !to) return res.status(400).json({ message: "from and to dates are required" });

      const bales = await db
        .select()
        .from(factoryBales)
        .where(
          and(
            eq(factoryBales.companyId, companyId),
            isNull(factoryBales.deletedAt),
            notInArray(factoryBales.status, [...PRODUCTION_EXCLUDED_STATUSES]),
            sql`DATE(${factoryBales.finalizedAt}) >= ${from}`,
            sql`DATE(${factoryBales.finalizedAt}) <= ${to}`
          )
        );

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

      const result = summarizeDailyKpis(bales, wasteEntries);

      res.json(result);
    } catch (error: unknown) {
      logger.error("Error fetching daily KPIs:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.get("/api/factory/kpis/workers", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const from = req.query.from as string;
      const to = req.query.to as string;
      if (!from || !to) return res.status(400).json({ message: "from and to dates are required" });

      const bales = await db
        .select()
        .from(factoryBales)
        .where(
          and(
            eq(factoryBales.companyId, companyId),
            isNull(factoryBales.deletedAt),
            notInArray(factoryBales.status, [...PRODUCTION_EXCLUDED_STATUSES]),
            sql`DATE(${factoryBales.finalizedAt}) >= ${from}`,
            sql`DATE(${factoryBales.finalizedAt}) <= ${to}`
          )
        );

      const workers = await db.select().from(factoryWorkers).where(eq(factoryWorkers.companyId, companyId));

      const workerMap = new Map(workers.map((w) => [w.id, w] as const));

      const workerStats: Record<number, { workerId: number; workerName: string; balesCount: number; totalKg: number }> =
        {};

      for (const bale of bales) {
        const wId = bale.finalizedBy;
        if (!wId) continue;
        if (!workerStats[wId]) {
          const worker = workerMap.get(wId);
          workerStats[wId] = {
            workerId: wId,
            workerName: worker?.fullName || "Unknown",
            balesCount: 0,
            totalKg: 0,
          };
        }
        workerStats[wId].balesCount++;
        workerStats[wId].totalKg = plusMoney(workerStats[wId].totalKg, bale.weightKg);
      }

      const result = Object.values(workerStats).sort((a, b) => b.balesCount - a.balesCount);
      res.json(result);
    } catch (error: unknown) {
      logger.error("Error fetching worker KPIs:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.get("/api/factory/kpis/mixes", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const from = req.query.from as string;
      const to = req.query.to as string;
      if (!from || !to) return res.status(400).json({ message: "from and to dates are required" });

      const result = await mixMetrics(db, companyId, from, to);
      result.sort((a: { wastePct: number }, b: { wastePct: number }) => a.wastePct - b.wastePct);
      res.json(result);
    } catch (error: unknown) {
      logger.error("Error fetching mix KPIs:", { error: error });
      sendHttpError(res, error);
    }
  });

  // ───────────────────────────────────────────────
  // 5. Profitability
  // ───────────────────────────────────────────────
}

async function mixMetrics(db: Database, companyId: number, from: string, to: string) {
  const mixes = await db
    .select()
    .from(factoryMixBatches)
    .where(
      and(
        eq(factoryMixBatches.companyId, companyId),
        isNull(factoryMixBatches.deletedAt),
        sql`DATE(${factoryMixBatches.createdAt}) >= ${from}`,
        sql`DATE(${factoryMixBatches.createdAt}) <= ${to}`
      )
    );

  const mixIds = mixes.map((m) => m.id);
  if (mixIds.length === 0) return [];

  const sources = await db
    .select()
    .from(factoryMixBatchSources)
    .where(inArray(factoryMixBatchSources.mixBatchId, mixIds));
  const bales = await db
    .select()
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        isNull(factoryBales.deletedAt),
        notInArray(factoryBales.status, [...PRODUCTION_EXCLUDED_STATUSES]),
        inArray(factoryBales.mixBatchId, mixIds)
      )
    );
  const recorded = await db
    .select({ id: factoryWasteEntries.mixBatchId, kg: sql<string>`SUM(${factoryWasteEntries.kgWaste})` })
    .from(factoryWasteEntries)
    .where(and(eq(factoryWasteEntries.companyId, companyId), inArray(factoryWasteEntries.mixBatchId, mixIds)))
    .groupBy(factoryWasteEntries.mixBatchId);
  const waste = new Map(recorded.map((row) => [row.id, toMoney(row.kg).toNumber()]));
  return mixes.map((mix) => summarizeMixKpi(mix, sources, bales, waste.get(mix.id) ?? 0));
}
