import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { requireAuth } from "../../../auth";
import { db, type RawQueryRow } from "../../../db";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { sqlArray } from "../../../lib/sqlArray";
import { checkFactoryAdmin } from "../helpers/_helpers";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { companyIdFor } from "./productionPositionPlannerRoutesHelpers";
import {
  DATE_RE,
  loadEffectivePositionSnapshots,
  loadSavedPositionSnapshots,
  validateEntries,
  type PlanRow,
  type PositionNameRow,
} from "../../../services/factory/production-position-planner/productionPositionPlannerHelpers";
import { buildPlannerResponse } from "../../../services/factory/production-position-planner/productionPositionPlannerParts";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

// validateEntries and the date check keep their own messages; this fixes the shape.
const plannerNumber = z.union([z.number(), z.string()]);
const savePlanInput = {
  params: z.strictObject({ date: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    entries: z
      .array(
        z.strictObject({
          positionId: plannerNumber,
          targetBales: plannerNumber,
          bonusPerExtraBale: plannerNumber,
          bonusEnabled: z.boolean().optional(),
        })
      )
      .optional(),
    notes: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

export function registerProductionPositionPlannerRoutes(app: Express) {
  app.get("/api/factory/production-position-planner/:date", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = companyIdFor(req);
      const date = String(req.params.date ?? "");
      if (!companyId) return sendNoCompanySelected(res);
      if (!DATE_RE.test(date)) return res.status(400).json({ message: "Date must be YYYY-MM-DD" });
      res.json(await buildPlannerResponse(companyId, date));
    } catch (error: unknown) {
      logger.error("[ProductionPositionPlanner] GET error", { error: getErrorMessage(error) });
      sendHttpError(res, error);
    }
  });

  app.post(
    "/api/factory/production-position-planner/:date",
    requireAuth,
    validateRequest(savePlanInput),
    async (req: Request, res: Response) => {
      try {
        if (!checkFactoryAdmin(req, res)) return;
        const companyId = companyIdFor(req);
        const date = String(req.params.date ?? "");
        if (!companyId) return sendNoCompanySelected(res);
        if (!DATE_RE.test(date)) return res.status(400).json({ message: "Date must be YYYY-MM-DD" });
        const entries = validateEntries(req.body?.entries);
        const notes = typeof req.body?.notes === "string" ? req.body.notes.slice(0, 5000) : null;

        const effective = await loadEffectivePositionSnapshots(companyId, date);
        const effectiveById = new Map(effective.map((entry) => [entry.positionId, entry]));

        const requestedIds = entries.map((entry) => entry.positionId);
        if (requestedIds.length > 0) {
          const existingResult = await db.execute<RawQueryRow<PositionNameRow>>(sql`
          SELECT id, name
          FROM factory_production_positions
          WHERE company_id = ${companyId} AND id = ANY(${sqlArray(requestedIds)})
        `);
          if (existingResult.rows.length !== requestedIds.length) {
            return res
              .status(400)
              .json({ message: "One or more production positions belong to another company or do not exist" });
          }
        }

        await db.transaction(async (tx) => {
          await tx.execute(sql`
          INSERT INTO factory_production_plans (company_id, plan_date, category_ids, notes)
          VALUES (${companyId}, ${date}::date, '[]', ${notes})
          ON CONFLICT (company_id, plan_date)
          DO UPDATE SET notes = EXCLUDED.notes
        `);
          const planResult = await tx.execute<RawQueryRow<PlanRow>>(sql`
          SELECT id FROM factory_production_plans
          WHERE company_id = ${companyId} AND plan_date = ${date}::date
          LIMIT 1
        `);
          const planId = Number(planResult.rows[0]?.id);
          if (!planId) throw new Error("Could not resolve production plan");

          await tx.execute(sql`DELETE FROM factory_production_position_plan_entries WHERE plan_id = ${planId}`);

          for (const entry of entries) {
            let snapshot = effectiveById.get(entry.positionId) ?? null;
            if (!snapshot) {
              const positionResult = await tx.execute<RawQueryRow<PositionNameRow>>(sql`
              SELECT id, name FROM factory_production_positions
              WHERE company_id = ${companyId} AND id = ${entry.positionId}
              LIMIT 1
            `);
              const position = positionResult.rows[0];
              if (!position) throw new Error("Production position not found");
              snapshot = {
                positionId: Number(position.id),
                positionName: String(position.name),
                targetBales: 0,
                bonusPerExtraBale: 0,
                bonusEnabled: false,
                members: [],
                saved: false,
              };
            }
            const memberJson = JSON.stringify(snapshot.members);
            await tx.execute(sql`
            INSERT INTO factory_production_position_plan_entries (
              plan_id, company_id, position_id, position_name_snapshot,
              target_bales, bonus_per_extra_bale, bonus_enabled, member_snapshot,
              updated_at
            ) VALUES (
              ${planId}, ${companyId}, ${entry.positionId}, ${snapshot.positionName},
              ${entry.targetBales}, ${String(entry.bonusPerExtraBale)}, ${entry.bonusEnabled},
              ${memberJson}::jsonb, NOW()
            )
          `);
          }
        });

        res.json(await buildPlannerResponse(companyId, date));
      } catch (error: unknown) {
        logger.error("[ProductionPositionPlanner] POST error", { error: getErrorMessage(error) });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get(
    "/api/factory/production-position-planner/:date/copy-previous",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = companyIdFor(req);
        const date = String(req.params.date ?? "");
        if (!companyId) return sendNoCompanySelected(res);
        if (!DATE_RE.test(date)) return res.status(400).json({ message: "Date must be YYYY-MM-DD" });

        const previousResult = await db.execute<RawQueryRow<PlanRow>>(sql`
        SELECT p.id, p.plan_date, p.notes
        FROM factory_production_plans p
        WHERE p.company_id = ${companyId}
          AND p.plan_date < ${date}::date
          AND EXISTS (
            SELECT 1 FROM factory_production_position_plan_entries e WHERE e.plan_id = p.id
          )
        ORDER BY p.plan_date DESC
        LIMIT 1
      `);
        const previous = previousResult.rows[0];
        if (!previous) return res.json({ fromDate: null, notes: "", entries: [] });

        const previousEntries = await loadSavedPositionSnapshots(Number(previous.id), companyId);
        const currentEntries = await loadEffectivePositionSnapshots(companyId, date);
        const previousById = new Map(previousEntries.map((entry) => [entry.positionId, entry]));
        const merged = currentEntries.map((entry) => {
          const prior = previousById.get(entry.positionId);
          return prior
            ? {
                ...entry,
                targetBales: prior.targetBales,
                bonusPerExtraBale: prior.bonusPerExtraBale,
                bonusEnabled: prior.bonusEnabled,
              }
            : entry;
        });
        res.json({
          fromDate: String(previous.plan_date),
          notes: previous.notes ?? "",
          entries: merged,
        });
      } catch (error: unknown) {
        logger.error("[ProductionPositionPlanner] copy previous error", { error: getErrorMessage(error) });
        sendHttpError(res, error);
      }
    }
  );
}
