// Extracted from ./registerV5ContainerPlanBaleRoutes.ts
import { normalizeSearchText } from "@shared/searchNormalization";
import { companyIdFor, positiveInt } from "./container-plan-request";
import type { Express, Request, Response } from "express";
import { pool } from "../../../db";
import { requireAuth } from "../../../auth";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { buildPlanAssignmentSummary, normalizeBaleToken } from "@shared/containerBaleAssignment";
import type { PlannerQueryable } from "./container-planner-source";
import { loadAssignmentState, loadPlanHeader, lookupBales, toAssignableBale } from "./container-plan-bales-data";

export function registerV5ContainerPlanBaleReadRoutes(app: Express) {
  // Loading screen: planned vs physically assigned, container by container.
  app.get("/api/factory/v5/container-plans/:planId/bales", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = companyIdFor(req);
      const planId = positiveInt(req.params.planId);
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      if (!planId) return res.status(400).json({ message: "Invalid plan id" });

      const client = pool as unknown as PlannerQueryable;
      const header = await loadPlanHeader(client, companyId, planId, false);
      if (!header) return res.status(404).json({ message: "Container plan not found" });

      const containers = await loadAssignmentState(client, companyId, planId);
      const summary = buildPlanAssignmentSummary(containers);

      const unassignedResult = await client.query<{ articleCode: string; productName: string; qty: number }>(
        `SELECT fb.article_code AS "articleCode",
                COALESCE(MAX(fb.product_name), fb.article_code) AS "productName",
                COUNT(*)::int AS qty
         FROM factory_bales fb
         LEFT JOIN factory_container_plan_bales cpb
           ON cpb.bale_id = fb.id AND cpb.company_id = fb.company_id
         WHERE fb.company_id = $1
           AND fb.deleted_at IS NULL
           AND fb.status = 'IN_STOCK'
           AND cpb.id IS NULL
         GROUP BY fb.article_code
         ORDER BY fb.article_code`,
        [companyId]
      );

      return res.json({
        planId,
        planName: header.name,
        checkedAt: new Date().toISOString(),
        summary,
        containers: containers.map((container) => ({
          containerId: container.containerId,
          containerName: container.containerName,
          assignments: container.assignments,
        })),
        unassignedStock: unassignedResult.rows.map((row) => ({
          articleCode: String(row.articleCode),
          productName: String(row.productName || row.articleCode),
          qty: Number(row.qty || 0),
        })),
      });
    } catch (error: unknown) {
      logger.error("[V5] container plan bale summary error", { error });
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Search-and-select: eligible, still-unreserved bales for one product.
  app.get(
    "/api/factory/v5/container-plans/:planId/bale-candidates",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = companyIdFor(req);
        const planId = positiveInt(req.params.planId);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (!planId) return res.status(400).json({ message: "Invalid plan id" });

        const articleCode = typeof req.query.articleCode === "string" ? req.query.articleCode.trim() : "";
        const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
        const compactSearch = normalizeSearchText(search);
        const requestedLimit = Number(req.query.limit);
        const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 500) : 100;

        const result = await pool.query(
          `SELECT fb.id, fb.bale_code AS "baleCode", fb.reference_number AS "referenceNumber",
                  fb.article_code AS "articleCode", fb.product_name AS "productName",
                  fb.weight_kg AS "weightKg", fb.status
           FROM factory_bales fb
           LEFT JOIN factory_container_plan_bales cpb
             ON cpb.bale_id = fb.id AND cpb.company_id = fb.company_id
           WHERE fb.company_id = $1
             AND fb.deleted_at IS NULL
             AND fb.status = 'IN_STOCK'
             AND cpb.id IS NULL
             AND ($2 = '' OR fb.article_code = $2)
             AND ($3 = '' OR UPPER(fb.bale_code) LIKE '%' || UPPER($3) || '%'
                          OR UPPER(fb.reference_number) LIKE '%' || UPPER($3) || '%'
                          OR regexp_replace(lower(COALESCE(fb.bale_code, '')), '[^[:alnum:]]+', '', 'g') LIKE '%' || $4 || '%'
                          OR regexp_replace(lower(COALESCE(fb.reference_number, '')), '[^[:alnum:]]+', '', 'g') LIKE '%' || $4 || '%')
           ORDER BY fb.id
           LIMIT $5`,
          [companyId, articleCode, search, compactSearch, limit]
        );

        return res.json({
          planId,
          articleCode: articleCode || null,
          limit,
          candidates: result.rows.map((row) => ({
            id: Number(row.id),
            baleCode: String(row.baleCode),
            referenceNumber: String(row.referenceNumber),
            articleCode: String(row.articleCode || ""),
            productName: String(row.productName || row.articleCode || ""),
            weightKg: Number(row.weightKg || 0),
            status: String(row.status),
          })),
        });
      } catch (error: unknown) {
        logger.error("[V5] container plan bale candidates error", { error });
        return res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Barcode scan resolution - one code in, a verdict out, no write.
  app.get("/api/factory/v5/container-plans/:planId/bale-scan", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = companyIdFor(req);
      const planId = positiveInt(req.params.planId);
      const code = normalizeBaleToken(req.query.code);
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      if (!planId) return res.status(400).json({ message: "Invalid plan id" });
      if (!code) return res.status(400).json({ message: "Scan a bale code first" });

      const rows = await lookupBales(pool as unknown as PlannerQueryable, companyId, [], [code]);
      if (rows.length === 0) {
        return res.json({ found: false, code, bale: null });
      }
      return res.json({ found: true, code, bale: toAssignableBale(rows[0]) });
    } catch (error: unknown) {
      logger.error("[V5] container plan bale scan error", { error });
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
