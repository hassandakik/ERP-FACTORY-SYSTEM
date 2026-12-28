/**
 * factoryIntelligenceRoutes: FactoryMixOptimize endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import type { AppDb, AuthMiddleware } from "../shared/routeBoundaryTypes";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { eq, and, sql, isNull } from "drizzle-orm";
import { factorySettings, factoryBaleProducts, factorySuppliers } from "@shared/schema";
import { toMoney } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import { BALE_ELIGIBLE } from "../../services/factory-intelligence/baleSql";
import { estimateMix } from "../../services/factory-intelligence/mixEstimate";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const numberLike = z.union([z.number(), z.string()]);

const material = z.strictObject({
  supplierId: numberLike.nullable(),
  costPerKg: z.coerce.number().nonnegative().nullable(),
  kgAvailable: z.coerce.number().nonnegative().optional(),
});
const margin = z.coerce.number().min(0).lt(100).nullish();
const mixOptimizeInput = {
  query: emptyQuery,
  body: z.strictObject({
    companyId: numberLike.nullish(),
    targetProductId: numberLike.nullish(),
    desiredMarginPct: margin,
    availableMaterials: z.array(material).nullish(),
    targetProduct: numberLike.nullish(),
    desiredMargin: margin,
    materials: z.array(material).nullish(),
  }),
} satisfies RequestSchemas;

type HistoryRow = {
  id: number;
  supplierId: number | null;
  containerId: number | null;
  kg: string;
  cost: string;
  waste: string | null;
  weight: string;
};

async function loadHistory(db: AppDb, companyId: number, productId: number) {
  const rows = await db.execute(sql`
 WITH target AS (
   SELECT b.mix_batch_id,AVG(b.weight_kg) AS weight
   FROM factory_bales b WHERE b.company_id=${companyId} AND b.product_id=${productId}
   AND ${BALE_ELIGIBLE}
   GROUP BY b.mix_batch_id
 ), waste AS (
   SELECT mix_batch_id,SUM(kg_waste) AS kg FROM factory_waste_entries
   WHERE company_id=${companyId} GROUP BY mix_batch_id
 )
 SELECT mb.id,t.weight,w.kg AS waste,ms.weight_kg AS kg,ms.cost_per_kg AS cost,
 ms.container_id AS "containerId",COALESCE(ms.inventory_supplier_id,ms.supplier_id,c.supplier_id) AS "supplierId"
 FROM target t JOIN factory_mix_batches mb ON mb.id=t.mix_batch_id
 JOIN factory_mix_batch_sources ms ON ms.mix_batch_id=mb.id
 LEFT JOIN waste w ON w.mix_batch_id=mb.id
 LEFT JOIN factory_containers c ON c.id=ms.container_id AND c.company_id=mb.company_id
 WHERE mb.company_id=${companyId} AND mb.deleted_at IS NULL AND mb.status IN ('COMPLETED','CLOSED')
 ORDER BY mb.id DESC,ms.id`);
  return resultRows<HistoryRow>(rows);
}

function historicalEstimates(rows: HistoryRow[], weight: number, extra: number, marginPct: number) {
  const groups = new Map<number, HistoryRow[]>();
  for (const row of rows) {
    const group = groups.get(row.id) ?? [];
    group.push(row);
    groups.set(row.id, group);
  }
  return [...groups.values()]
    .map((group) => estimateMix(group, weight || Number(group[0].weight), extra, marginPct, group[0].waste))
    .filter((item) => item !== null)
    .sort((a, b) => (a.historicalWastePct ?? Infinity) - (b.historicalWastePct ?? Infinity))
    .slice(0, 3);
}

export function registerFactoryMixOptimizeRoutes(app: Express, requireAuth: AuthMiddleware, db: AppDb) {
  app.post(
    "/api/factory/mix/optimize",
    requireAuth,
    validateRequest(mixOptimizeInput),
    async (req: Request, res: Response) => {
      try {
        const body = mixOptimizeInput.body.parse(req.body);
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const productId = Number(body.targetProductId ?? body.targetProduct);
        const marginPct = body.desiredMarginPct ?? body.desiredMargin ?? 20;
        if (!Number.isSafeInteger(productId) || productId <= 0) return res.json({ suggestions: [] });
        const [product] = await db
          .select({ weight: factoryBaleProducts.weightPerBaleKg })
          .from(factoryBaleProducts)
          .where(
            and(
              eq(factoryBaleProducts.id, productId),
              eq(factoryBaleProducts.companyId, companyId),
              isNull(factoryBaleProducts.deletedAt)
            )
          );
        if (!product) return res.json({ suggestions: [] });
        const [settings] = await db.select().from(factorySettings).where(eq(factorySettings.companyId, companyId));
        const extra = toMoney(settings?.laborCostPerKg).plus(toMoney(settings?.overheadPerKg)).toNumber();
        const weight = Number(product.weight);
        const suppliers = await db
          .select({ id: factorySuppliers.id, name: factorySuppliers.name })
          .from(factorySuppliers)
          .where(eq(factorySuppliers.companyId, companyId));
        const names = new Map(suppliers.map((s) => [s.id, s.name]));
        const materials = selectedMaterials(body, names);
        const trial = estimateMix(materials, weight, extra, marginPct, null);
        const plans = trial
          ? [trial]
          : historicalEstimates(await loadHistory(db, companyId, productId), weight, extra, marginPct);
        const suggestions = plans.map((plan) => ({
          ...plan,
          historicalWastePercent: plan.historicalWastePct,
          sources: plan.sources.map((s) => ({ ...s, supplier: names.get(s.supplierId ?? 0) ?? "—" })),
        }));
        res.json({ suggestions });
      } catch (error: unknown) {
        logger.error("Error optimizing mix:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  // ───────────────────────────────────────────────
  // 9. Traceability
  // ───────────────────────────────────────────────
}

function selectedMaterials(body: z.infer<typeof mixOptimizeInput.body>, names: Map<number, string>) {
  return (body.availableMaterials ?? body.materials ?? [])
    .map((m) => ({
      supplierId: Number(m.supplierId),
      containerId: null,
      kg: String(m.kgAvailable ?? 1),
      cost: String(m.costPerKg ?? 0),
    }))
    .filter((m) => names.has(m.supplierId) && Number(m.kg) > 0);
}
