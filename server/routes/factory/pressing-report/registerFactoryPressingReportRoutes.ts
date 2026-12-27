// Extracted from ./factoryPressingReportRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { pool } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryLocalDate } from "../../../services/factory/pressingShiftTime";
import { mergePressingHourlyTargets } from "../../../services/factory/pressing-report/pressingHourlyTargetRules";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import {
  PRESSING_WORKDAYS,
  pressingWeekdayFromDate,
  pressingWeeklyScheduleForDay,
  pressingWeeklyScheduleForWeekday,
} from "../../../services/factory/pressing-report/pressingDailySchedule";
import { context, handleError } from "./factoryPressingReportRoutesConditions";
import { registerPressingReportTargetRoutes } from "./registerPressingReportTargetRoutes";
import { registerPressingReportViewRoutes } from "./registerPressingReportViewRoutes";

export function registerFactoryPressingReportRoutes(app: Express): void {
  // Team-wide totals are safe for permitted pressing workers to see. Keep the
  // individual confirmation history endpoint operator-scoped for non-admins.
  app.get("/api/factory/pressing-machines/report/worker-totals", requireAuth, async (req: Request, res: Response) => {
    try {
      const ctx = await context(req);
      // P1/P2/P3 are the dedicated pressing worker logins. Other accounts
      // (including Admin, Manager, Owner and Developer) must never appear in
      // the worker scoreboard, even if they initialized a pressing station.
      // Membership is checked in the active company; no cross-company rows.
      // Use the server's Beirut calendar date, not the browser's local timezone.
      // Without a day parameter the endpoint follows today's day after midnight.
      const serverToday = factoryLocalDate(new Date(), PRESSING_TIME_ZONE);
      const value = typeof req.query.day === "string" ? req.query.day : serverToday;
      const day = z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .refine(
          (date) =>
            !Number.isNaN(Date.parse(date + "T00:00:00Z")) &&
            new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date
        )
        .parse(value);
      const result = await pool.query(
        `SELECT u.id AS "userId",
          COALESCE(NULLIF(BTRIM(MAX(p.display_name)), ''), 'Display name not set') AS "name",
          COUNT(c.id)::integer AS "totalBales",
          COALESCE(SUM(c.weight_kg), 0)::numeric(18,3) AS "totalKg"
        FROM users u
        LEFT JOIN factory_user_profiles p
          ON p.company_id = $1 AND p.user_id = u.id
        LEFT JOIN factory_pressing_confirmations c
          ON c.company_id = $1 AND c.user_id = u.id AND c.voided_at IS NULL
          AND c.confirmed_at >= ($2::date::timestamp AT TIME ZONE '${PRESSING_TIME_ZONE}')
          AND c.confirmed_at < (($2::date + 1)::timestamp AT TIME ZONE '${PRESSING_TIME_ZONE}')
        WHERE UPPER(BTRIM(u.username)) IN ('P1', 'P2', 'P3')
          AND EXISTS (
            SELECT 1 FROM user_company_roles r
            WHERE r.company_id = $1 AND r.user_id = u.id
              AND r.role IN ('User', 'Normal User')
          )
        GROUP BY u.id, u.username
        ORDER BY UPPER(BTRIM(u.username))`,
        [ctx.companyId, day]
      );
      res.set("Cache-Control", "private, no-store");
      return res.json({ day, serverToday, workers: result.rows });
    } catch (error) {
      return handleError(res, error);
    }
  });

  // Uses the same three dedicated P1/P2/P3 accounts as the worker scoreboard.
  // An hour is measured by server-confirmed UTC instants. The generated
  // Beirut-local day is 23/24/25 hours as appropriate across DST changes.
  app.get("/api/factory/pressing-machines/report/hourly-targets", requireAuth, async (req: Request, res: Response) => {
    try {
      const ctx = await context(req);
      const value =
        typeof req.query.day === "string" ? req.query.day : factoryLocalDate(new Date(), PRESSING_TIME_ZONE);
      const day = z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .refine(
          (date) =>
            !Number.isNaN(Date.parse(date + "T00:00:00Z")) &&
            new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date
        )
        .parse(value);
      const workersResult = await pool.query(
        'SELECT u.id AS "userId", UPPER(BTRIM(u.username)) AS "slot", ' +
          "COALESCE(NULLIF(BTRIM(MAX(p.display_name)), ''), 'Display name not set') AS name " +
          "FROM users u LEFT JOIN factory_user_profiles p ON p.company_id=$1 AND p.user_id=u.id " +
          "WHERE UPPER(BTRIM(u.username)) IN ('P1','P2','P3') AND EXISTS (" +
          "SELECT 1 FROM user_company_roles r WHERE r.company_id=$1 AND r.user_id=u.id " +
          "AND r.role IN ('User','Normal User')) " +
          "GROUP BY u.id,u.username ORDER BY UPPER(BTRIM(u.username))",
        [ctx.companyId]
      );
      const settings = await pool.query(
        "SELECT extra_settings->'pressingWorkerTargetsKg' AS targets, " +
          "extra_settings->'pressingHourlyTargetsByDateKg'->($2::text) AS \"hourlyTargets\", " +
          "extra_settings->'pressingHourlyDailySchedulesKg' AS \"dailySchedules\", " +
          "extra_settings->'pressingHourlyWeeklySchedulesKg' AS \"weeklySchedules\" " +
          "FROM factory_settings WHERE company_id=$1",
        [ctx.companyId, day]
      );
      const raw = settings.rows[0]?.targets;
      const targets = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
      const rawHourly = settings.rows[0]?.hourlyTargets;
      // A reusable daily schedule is effective from its save date onward.
      // Single-day overrides remain highest priority; older days are unchanged.
      const weeklySchedules = settings.rows[0]?.weeklySchedules;
      const legacySchedules = settings.rows[0]?.dailySchedules;
      const dailySchedule = pressingWeeklyScheduleForDay(weeklySchedules, legacySchedules, day);
      const serverToday = factoryLocalDate(new Date(), PRESSING_TIME_ZONE);
      const editableWeeklySchedulesKg: Record<string, Record<string, number>> = {};
      const editableWeeklyScheduleEffectiveDays: Record<string, string | null> = {};
      for (const weekday of PRESSING_WORKDAYS) {
        const template = pressingWeeklyScheduleForWeekday(weeklySchedules, legacySchedules, serverToday, weekday);
        editableWeeklySchedulesKg[String(weekday)] = template.hours;
        editableWeeklyScheduleEffectiveDays[String(weekday)] = template.effectiveDay;
      }
      // Date-specific overrides (including explicit 0 KG) win over the recurring schedule.
      const hourlyTargetsKg = mergePressingHourlyTargets(dailySchedule.hours, rawHourly);
      const workers = workersResult.rows.map((row) => {
        const configured = Number(targets[String(row.userId)]);
        return {
          ...row,
          targetKgPerHour:
            targets[String(row.userId)] !== undefined &&
            targets[String(row.userId)] !== null &&
            targets[String(row.userId)] !== "" &&
            Number.isFinite(configured) &&
            configured >= 0 &&
            configured <= 100000
              ? configured
              : 850,
        };
      });
      const result = await pool.query(
        "WITH hours AS (SELECT generate_series(" +
          "($2::date::timestamp AT TIME ZONE '" +
          PRESSING_TIME_ZONE +
          "'), " +
          "(($2::date + 1)::timestamp AT TIME ZONE '" +
          PRESSING_TIME_ZONE +
          "') - interval '1 hour', " +
          "interval '1 hour') AS hour_start), " +
          "scans AS (SELECT c.user_id, " +
          "date_trunc('hour', c.confirmed_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS hour_start, " +
          "COUNT(*)::integer AS bales, COALESCE(SUM(c.weight_kg),0)::numeric(18,3) AS kg " +
          "FROM factory_pressing_confirmations c WHERE c.company_id=$1 AND c.voided_at IS NULL " +
          "AND c.confirmed_at >= ($2::date::timestamp AT TIME ZONE '" +
          PRESSING_TIME_ZONE +
          "') " +
          "AND c.confirmed_at < (($2::date + 1)::timestamp AT TIME ZONE '" +
          PRESSING_TIME_ZONE +
          "') " +
          "GROUP BY c.user_id,date_trunc('hour', c.confirmed_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') " +
          'SELECT h.hour_start AS "hourStart", w.user_id AS "userId", ' +
          "COALESCE(s.bales,0)::integer AS bales, COALESCE(s.kg,0)::numeric(18,3) AS kg " +
          "FROM hours h CROSS JOIN (SELECT u.id AS user_id FROM users u " +
          "WHERE UPPER(BTRIM(u.username)) IN ('P1','P2','P3') " +
          "AND EXISTS (SELECT 1 FROM user_company_roles r WHERE r.company_id=$1 AND r.user_id=u.id " +
          "AND r.role IN ('User','Normal User'))) w " +
          "LEFT JOIN scans s ON s.user_id=w.user_id AND s.hour_start=h.hour_start " +
          "ORDER BY h.hour_start DESC,w.user_id",
        [ctx.companyId, day]
      );
      res.set("Cache-Control", "private, no-store");
      return res.json({
        day,
        serverNow: new Date().toISOString(),
        canEdit: ctx.canCorrect,
        workers,
        hours: result.rows,
        hourlyTargetsKg,
        dailyScheduleKg: dailySchedule.hours,
        dailyScheduleEffectiveDay: dailySchedule.effectiveDay,
        editableWeeklySchedulesKg,
        editableWeeklyScheduleEffectiveDays,
        scheduledWorkday: pressingWeekdayFromDate(day) !== 0 || Object.keys(dailySchedule.hours).length > 0,
      });
    } catch (error) {
      return handleError(res, error);
    }
  });

  registerPressingReportTargetRoutes(app);

  return registerPressingReportViewRoutes(app);
}
