// Extracted from ./registerFactoryPressingReportRoutes.ts
import type { Express, Request, Response } from "express";
import { pool } from "../../../db";
import { requireAuth } from "../../../auth";
import { pressingReportFiltersSchema } from "@shared/pressingReportContracts";
import { factoryLocalDate } from "../../../services/factory/pressingShiftTime";
import {
  pressingScheduleHours,
  pressingWeeklyScheduleInputSchema,
  savePressingDateHourTarget,
  savePressingWeeklySchedule,
} from "../../../services/factory/pressing-report/pressingHourlyTargetRules";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { context, handleError } from "./factoryPressingReportRoutesConditions";
import {
  ReportPermissionError,
  invalidDateTimeRange,
} from "../../../services/factory/pressing-report/factoryPressingReportConditions";
import { report } from "../../../services/factory/pressing-report/factoryPressingReportReport";
import { completeHistoryRequested, sendHistoryCapacityError } from "../../../lib/completeHistorySnapshot";
import { servePressingHistory } from "./servePressingHistory";
import { validateRequest } from "../../../lib/validateRequest";
import {
  dailyScheduleInput,
  hourlyTargetInput,
  pressingHourlyTargetBodySchema,
} from "./registerFactoryPressingReportRoutesSchemas";

export function registerPressingReportTargetRoutes(app: Express) {
  // Each Monday–Saturday template stores all ten hourly slots together.
  // Each selected weekday has its own effective-dated version from today onward.
  // Sundays are excluded. Only Admin/Owner (not POS view-only) can update.
  app.put(
    "/api/factory/pressing-machines/report/hourly-targets/daily-schedule",
    requireAuth,
    validateRequest(dailyScheduleInput),
    async (req: Request, res: Response) => {
      try {
        const ctx = await context(req);
        if (!ctx.canCorrect)
          throw new ReportPermissionError(
            403,
            "PRESSING_TARGET_FORBIDDEN",
            "Only Admin or Owner may edit pressing targets"
          );
        const input = pressingWeeklyScheduleInputSchema.parse(req.body);
        const effectiveDay = factoryLocalDate(new Date(), PRESSING_TIME_ZONE);
        const hours = pressingScheduleHours(input.targetsKg);
        // One atomic JSONB patch preserves schedules for all other weekdays,
        // prior effective dates, and unrelated company settings.
        await savePressingWeeklySchedule(pool, {
          companyId: ctx.companyId,
          effectiveDay,
          weekday: input.weekday,
          hours,
        });
        res.set("Cache-Control", "private, no-store");
        return res.json({ saved: true, effectiveDay, weekday: input.weekday, hourlyTargetsKg: hours });
      } catch (error) {
        return handleError(res, error);
      }
    }
  );

  // Store targets in existing company-scoped Factory settings, with an atomic
  // JSONB update so unrelated flags and other workers' targets are not lost.
  // Only Admin / Owner may edit; workers may not change their own targets.
  app.put(
    "/api/factory/pressing-machines/report/hourly-targets",
    requireAuth,
    validateRequest(hourlyTargetInput),
    async (req: Request, res: Response) => {
      try {
        const ctx = await context(req);
        if (!ctx.canCorrect)
          throw new ReportPermissionError(
            403,
            "PRESSING_TARGET_FORBIDDEN",
            "Only Admin or Owner may edit pressing targets"
          );
        const input = pressingHourlyTargetBodySchema.parse(req.body);
        if ("hour" in input) {
          // Date-scoped hourly targets preserve historical comparisons. Each
          // hour applies to all three workers and overrides their legacy defaults.
          // A single atomic JSONB upsert preserves unrelated settings and dates.
          await savePressingDateHourTarget(pool, {
            companyId: ctx.companyId,
            day: input.day,
            hour: input.hour,
            targetKgPerHour: input.targetKgPerHour,
          });
          return res.json({ saved: true, day: input.day, hour: input.hour, targetKgPerHour: input.targetKgPerHour });
        }
        const eligible = await pool.query(
          "SELECT 1 FROM users u WHERE u.id=$2 AND UPPER(BTRIM(u.username)) IN ('P1','P2','P3') " +
            "AND EXISTS (SELECT 1 FROM user_company_roles r WHERE r.company_id=$1 AND r.user_id=u.id " +
            "AND r.role IN ('User','Normal User'))",
          [ctx.companyId, input.userId]
        );
        if (!eligible.rowCount)
          return res
            .status(404)
            .json({ code: "PRESSING_WORKER_NOT_FOUND", message: "Pressing worker not found in this company" });
        await pool.query(
          "INSERT INTO factory_settings (company_id,extra_settings,updated_at) " +
            "VALUES ($1,jsonb_build_object('pressingWorkerTargetsKg',jsonb_build_object($2::text,$3::numeric)),now()) " +
            "ON CONFLICT (company_id) DO UPDATE SET " +
            "extra_settings=COALESCE(factory_settings.extra_settings,'{}'::jsonb) || " +
            "jsonb_build_object('pressingWorkerTargetsKg', " +
            "COALESCE(factory_settings.extra_settings->'pressingWorkerTargetsKg','{}'::jsonb) || " +
            "jsonb_build_object($2::text,$3::numeric)),updated_at=now()",
          [ctx.companyId, input.userId, input.targetKgPerHour]
        );
        return res.json({ saved: true, userId: input.userId, targetKgPerHour: input.targetKgPerHour });
      } catch (error) {
        return handleError(res, error);
      }
    }
  );

  app.get("/api/factory/pressing-machines/report", requireAuth, async (req: Request, res: Response) => {
    try {
      const ctx = await context(req);
      if (completeHistoryRequested(req)) return await servePressingHistory(req, res);
      const filters = pressingReportFiltersSchema.parse(req.query);
      if (invalidDateTimeRange(filters)) {
        return res.status(400).json({
          code: "PRESSING_INVALID_DATES",
          message: "Start date/time cannot exceed end date/time; time filters require a date",
        });
      }
      return res.json(await report(ctx, filters));
    } catch (error) {
      if (sendHistoryCapacityError(res, error)) return;
      return handleError(res, error);
    }
  });
}
