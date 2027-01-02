/**
 * factoryBalesRoutes: BalesReport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { resultRows } from "../../../lib/queryResult";
import { getClientDate } from "../../../lib/dateUtils";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { sumMoney, toMoney } from "../../../lib/money";

import { factoryRawStock, factoryMixBatches } from "@shared/schema";
import { productionReportingSource } from "../../../services/factory/pendingProductionReporting";
import { eq, and, sql } from "drizzle-orm";

import { _getKpiCached, _setKpiCached } from "./_helpers";
import { registerBaleDailySummaryAndHistoryRoutes } from "./registerBaleDailySummaryAndHistoryRoutes";
import { registerBaleBarcodeLookupRoute } from "./registerBaleBarcodeLookupRoute";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { loadProductionSummary } from "../../../services/factory/bales/loadProductionSummary";

export function registerBalesReportRoutes(app: Express) {
  registerBaleDailySummaryAndHistoryRoutes(app);
  registerBaleBarcodeLookupRoute(app);
  registerProductionSummaryRoute(app);
}

function registerProductionSummaryRoute(app: Express) {
  // ───────────────────────────────────────────────
  // 11. Factory Production Summary
  // ───────────────────────────────────────────────

  app.get("/api/factory/production-summary", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      res.json(await loadProductionSummary(companyId));
    } catch (error: unknown) {
      logger.error("Error fetching production summary:", { error: error });
      sendHttpError(res, error);
    }
  });

  // ───────────────────────────────────────────────
  // Factory Dashboard KPIs
  // ───────────────────────────────────────────────

  app.get("/api/factory/dashboard-kpis", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const _kpiKey = `factory-kpis:${companyId}:${todayStart.toDateString()}`;
      const _kpiHit = _getKpiCached(_kpiKey);
      if (_kpiHit) return res.json(_kpiHit);

      // Fire all three independent DB queries in parallel
      const [rawStockTotals, todayMixBatches, todayBales] = await Promise.all([
        db
          .select({
            totalReceived: sql<string>`COALESCE(SUM(${factoryRawStock.receivedKg}), 0)`,
            totalUsed: sql<string>`COALESCE(SUM(${factoryRawStock.usedKg}), 0)`,
          })
          .from(factoryRawStock)
          .where(eq(factoryRawStock.companyId, companyId)),

        db
          .select({ totalWeightKg: factoryMixBatches.totalWeightKg })
          .from(factoryMixBatches)
          .where(and(eq(factoryMixBatches.companyId, companyId), sql`${factoryMixBatches.createdAt} >= ${todayStart}`)),

        loadDashboardProduction(companyId, todayStart, getClientDate(req)),
      ]);

      const closingStockKg = toMoney(rawStockTotals[0]?.totalReceived).minus(toMoney(rawStockTotals[0]?.totalUsed));

      const kgsUsedToday = sumMoney(todayMixBatches.map((mb) => mb.totalWeightKg));
      const openingStockKg = closingStockKg.plus(kgsUsedToday);

      const balesPressedToday = todayBales.length;
      const totalBaleWeightToday = sumMoney(todayBales.map((b) => b.weightKg));

      const categoryMap: Record<string, { count: number; weights: string[] }> = {};
      for (const bale of todayBales) {
        const name = bale.productName || bale.category || "Unknown";
        if (!categoryMap[name]) categoryMap[name] = { count: 0, weights: [] };
        categoryMap[name].count++;
        categoryMap[name].weights.push(bale.weightKg);
      }
      const categories = Object.entries(categoryMap)
        .map(([name, data]) => ({
          name,
          count: data.count,
          totalKg: sumMoney(data.weights).toDecimalPlaces(3).toNumber(),
        }))
        .sort((a, b) => b.count - a.count);

      const _kpiResult = {
        openingStockKg: openingStockKg.toFixed(3),
        closingStockKg: closingStockKg.toFixed(3),
        balesPressedToday,
        kgsUsedToday: kgsUsedToday.toFixed(3),
        totalBaleWeightToday: totalBaleWeightToday.toFixed(3),
        categories,
        balesDetail: todayBales.map((b) => ({ ...b, quantity: 1 })),
      };
      _setKpiCached(_kpiKey, _kpiResult);
      res.json(_kpiResult);
    } catch (error: unknown) {
      logger.error("Error fetching factory dashboard KPIs:", { error: error });
      sendHttpError(res, error);
    }
  });
}

async function loadDashboardProduction(companyId: number, todayStart: Date, date: string) {
  const rows = await db.execute(sql`
    SELECT id, bale_code AS "baleCode", product_name AS "productName",
      category, weight_kg::text AS "weightKg", pressed_at AS "pressedAt", status
    FROM ${await productionReportingSource(companyId)} p
    WHERE (id > 0 AND pressed_at >= ${todayStart}) OR
      (id < 0 AND stock_entry_date = ${date}::date)
  `);
  return resultRows<{
    id: number;
    baleCode: string;
    productName: string | null;
    category: string | null;
    weightKg: string;
    pressedAt: Date | null;
    status: string;
  }>(rows);
}
