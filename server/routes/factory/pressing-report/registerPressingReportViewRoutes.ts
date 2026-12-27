// Extracted from ./registerFactoryPressingReportRoutes.ts
import type { Express, Request, Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { db, pool } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryPressingSavedViews } from "@shared/schema";
import { pressingSavedViewSchema } from "@shared/pressingReportContracts";
import { factoryLocalDate } from "../../../services/factory/pressingShiftTime";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { context, handleError } from "./factoryPressingReportRoutesConditions";
import {
  ReportPermissionError,
  invalidDateTimeRange,
} from "../../../services/factory/pressing-report/factoryPressingReportConditions";
import { validateRequest } from "../../../lib/validateRequest";
import { removeViewInput, saveView } from "./registerFactoryPressingReportRoutesSchemas";

export function registerPressingReportViewRoutes(app: Express) {
  app.get("/api/factory/pressing-machines/report/options", requireAuth, async (req: Request, res: Response) => {
    try {
      const ctx = await context(req);
      // Include assigned operators with zero scans so P1/P2/P3 filters are usable
      // before any production is recorded.
      const operators = ctx.supervisor
        ? (
            await pool.query(
              "WITH operator_ids AS (SELECT a.user_id FROM factory_pressing_assignments a WHERE a.company_id = $1 " +
                "UNION SELECT c.user_id FROM factory_pressing_confirmations c WHERE c.company_id = $1 " +
                "UNION SELECT u.id FROM users u JOIN user_company_roles r ON r.user_id = u.id " +
                "AND r.company_id = $1 AND r.role IN ('User', 'Normal User') " +
                "WHERE UPPER(BTRIM(u.username)) IN ('P1', 'P2', 'P3')) " +
                'SELECT o.user_id AS "userId", MAX(u.username) AS username, ' +
                "NULLIF(BTRIM(MAX(p.display_name)), '') AS \"displayName\", " +
                "EXISTS (SELECT 1 FROM user_company_roles r WHERE r.company_id = $1 " +
                "AND r.user_id = o.user_id AND r.role IN ('User', 'Normal User')) AS \"isPressingWorker\", " +
                "COALESCE(NULLIF(BTRIM(MAX(p.display_name)), ''), 'Display name not set') AS name " +
                "FROM operator_ids o LEFT JOIN users u ON u.id = o.user_id " +
                "LEFT JOIN factory_user_profiles p ON p.company_id = $1 AND p.user_id = o.user_id " +
                "LEFT JOIN factory_pressing_confirmations c ON c.company_id = $1 AND c.user_id = o.user_id " +
                "GROUP BY o.user_id ORDER BY name LIMIT 1500",
              [ctx.companyId]
            )
          ).rows
        : [];
      const weights = await pool.query(
        "SELECT DISTINCT c.weight_kg AS kg FROM factory_pressing_confirmations c " +
          "WHERE c.company_id = $1 AND c.voided_at IS NULL" +
          (ctx.supervisor ? "" : " AND c.user_id = $2") +
          " ORDER BY kg ASC LIMIT 200",
        ctx.supervisor ? [ctx.companyId] : [ctx.companyId, ctx.userId]
      );
      // The pressing scanner uses the same fixed IANA timezone as its report.
      const timeZone = PRESSING_TIME_ZONE;
      const serverToday = factoryLocalDate(new Date(), timeZone);
      return res.json({
        operators,
        canViewAll: ctx.supervisor,
        canCorrect: ctx.canCorrect,
        weightsKg: weights.rows.map((row) => String(row.kg)),
        serverToday,
        timeZone,
      });
    } catch (error) {
      return handleError(res, error);
    }
  });

  app.get("/api/factory/pressing-machines/report/views", requireAuth, async (req: Request, res: Response) => {
    try {
      const ctx = await context(req);
      const views = await db
        .select()
        .from(factoryPressingSavedViews)
        .where(
          and(eq(factoryPressingSavedViews.companyId, ctx.companyId), eq(factoryPressingSavedViews.userId, ctx.userId))
        )
        .orderBy(asc(factoryPressingSavedViews.name));
      return res.json(views);
    } catch (error) {
      return handleError(res, error);
    }
  });

  app.post("/api/factory/pressing-machines/report/views", requireAuth, validateRequest(saveView), async (req, res) => {
    try {
      const ctx = await context(req);
      const body = pressingSavedViewSchema.parse(req.body);
      if (invalidDateTimeRange(body.filters)) {
        return res
          .status(400)
          .json({ code: "PRESSING_INVALID_DATES", message: "Saved view has an invalid date/time range" });
      }
      if (!ctx.supervisor && body.filters.userId && body.filters.userId !== ctx.userId) {
        throw new ReportPermissionError(403, "PRESSING_REPORT_FORBIDDEN", "Cannot save filters for another operator");
      }
      const view = await db.transaction(async (tx) => {
        if (body.isDefault) {
          await tx
            .update(factoryPressingSavedViews)
            .set({ isDefault: false, updatedAt: new Date() })
            .where(
              and(
                eq(factoryPressingSavedViews.companyId, ctx.companyId),
                eq(factoryPressingSavedViews.userId, ctx.userId)
              )
            );
        }
        const [record] = await tx
          .insert(factoryPressingSavedViews)
          .values({
            companyId: ctx.companyId,
            userId: ctx.userId,
            name: body.name,
            reportMode: body.mode,
            filters: body.filters,
            visibleColumns: body.visibleColumns,
            isDefault: body.isDefault,
          })
          .onConflictDoUpdate({
            target: [
              factoryPressingSavedViews.companyId,
              factoryPressingSavedViews.userId,
              factoryPressingSavedViews.name,
            ],
            set: {
              reportMode: body.mode,
              filters: body.filters,
              visibleColumns: body.visibleColumns,
              isDefault: body.isDefault,
              updatedAt: new Date(),
            },
          })
          .returning();
        return record;
      });
      return res.json(view);
    } catch (error) {
      return handleError(res, error);
    }
  });

  app.post(
    "/api/factory/pressing-machines/report/views/:id/remove",
    requireAuth,
    validateRequest(removeViewInput),
    async (req: Request, res: Response) => {
      try {
        const ctx = await context(req);
        const id = Number(req.params.id);
        if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: "Invalid saved view ID" });
        const [removed] = await db
          .delete(factoryPressingSavedViews)
          .where(
            and(
              eq(factoryPressingSavedViews.id, id),
              eq(factoryPressingSavedViews.companyId, ctx.companyId),
              eq(factoryPressingSavedViews.userId, ctx.userId)
            )
          )
          .returning({ id: factoryPressingSavedViews.id });
        if (!removed) return res.status(404).json({ message: "Saved view not found" });
        return res.json(removed);
      } catch (error) {
        return handleError(res, error);
      }
    }
  );
}
