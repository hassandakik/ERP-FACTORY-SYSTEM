// Extracted from ./exportRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { pool } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { getExportJob, sendExportJobFile } from "../../services/exportJobs";
import { z } from "zod";
import { emptyBody, emptyQuery, stringIdParams, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { startExportJob } from "./startExportJob";
import { runExportJobInBackground } from "./runExportJobInBackground";
import { PRIVILEGED_ROLE_LIST } from "../../lib/privilegedRoles";

// The handler keeps its own "Valid email required" check.
const addRecipientInput = {
  query: emptyQuery,
  body: z.strictObject({ email: z.string().optional() }),
} satisfies RequestSchemas;

// The id goes to SQL as-is.
const deleteRecipientInput = { params: stringIdParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

const updateSettingsInput = {
  query: emptyQuery,
  body: z.strictObject({
    gmailUser: z.string().nullable().optional(),
    gmailAppPassword: z.string().nullable().optional(),
    scheduleEnabled: z.boolean().nullable().optional(),
    scheduleHour: z.union([z.number(), z.string()]).nullable().optional(),
    scheduleTimezone: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

// The handler checks the mode and the dates and keeps its messages.
const startExportInput = {
  query: emptyQuery,
  body: z.strictObject({
    mode: z.string().optional(),
    fromDate: z.string().nullable().optional(),
    toDate: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

export function registerExportRecipientRoutes(app: Express) {
  const guard = [requireAuth, requireRole(...PRIVILEGED_ROLE_LIST)];

  // ── Recipients ─────────────────────────────────────────────────────────────

  app.get("/api/export/recipients", guard, async (_req: Request, res: Response) => {
    try {
      const result = await pool.query(`SELECT id, email, active, created_at FROM export_recipients ORDER BY id`);
      res.json(result.rows);
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });

  app.post("/api/export/recipients", guard, validateRequest(addRecipientInput), async (req: Request, res: Response) => {
    const { email } = req.body;
    if (!email || typeof email !== "string" || !email.includes("@")) {
      return res.status(400).json({ message: "Valid email required" });
    }
    try {
      const result = await pool.query(`INSERT INTO export_recipients (email, active) VALUES ($1, true) RETURNING *`, [
        email.trim().toLowerCase(),
      ]);
      res.json(result.rows[0]);
    } catch (err: unknown) {
      if (getErrorMessage(err)?.includes("unique") || getErrorMessage(err)?.includes("duplicate")) {
        return res.status(409).json({ message: "Email already exists" });
      }
      sendHttpError(res, err);
    }
  });

  app.delete(
    "/api/export/recipients/:id",
    guard,
    validateRequest(deleteRecipientInput),
    async (req: Request, res: Response) => {
      try {
        await pool.query(`DELETE FROM export_recipients WHERE id = $1`, [req.params.id]);
        res.json({ success: true });
      } catch (err: unknown) {
        sendHttpError(res, err);
      }
    }
  );

  // ── Settings ───────────────────────────────────────────────────────────────

  app.get("/api/export/settings", guard, async (_req: Request, res: Response) => {
    try {
      const result = await pool.query(
        `SELECT id, gmail_user, schedule_enabled, last_run_at, schedule_hour, schedule_timezone FROM export_settings WHERE id = 1`
      );
      if (!result.rows || result.rows.length === 0) {
        return res.json({
          gmailUser: "",
          scheduleEnabled: false,
          lastRunAt: null,
          scheduleHour: 18,
          scheduleTimezone: "America/New_York",
        });
      }
      const row = result.rows[0];
      res.json({
        gmailUser: row.gmail_user || "",
        scheduleEnabled: row.schedule_enabled || false,
        lastRunAt: row.last_run_at || null,
        scheduleHour: row.schedule_hour ?? 18,
        scheduleTimezone: row.schedule_timezone || "America/New_York",
      });
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });
  app.put("/api/export/settings", guard, validateRequest(updateSettingsInput), async (req: Request, res: Response) => {
    const { gmailUser, gmailAppPassword, scheduleEnabled, scheduleHour, scheduleTimezone } = req.body;
    try {
      const existing = await pool.query(`SELECT id FROM export_settings WHERE id = 1`);
      if (!existing.rows || existing.rows.length === 0) {
        const resolveGmailUserAppPassword = () => [
          gmailUser || "",
          gmailAppPassword || "",
          scheduleEnabled ?? false,
          scheduleHour ?? 18,
          scheduleTimezone || "America/New_York",
        ];
        await pool.query(
          `INSERT INTO export_settings (id, gmail_user, gmail_app_password, schedule_enabled, schedule_hour, schedule_timezone) VALUES (1, $1, $2, $3, $4, $5)`,
          resolveGmailUserAppPassword()
        );
      } else {
        const setParts: string[] = [];
        const params = [];
        let idx = 1;
        if (gmailUser !== undefined) {
          setParts.push(`gmail_user = $${idx++}`);
          params.push(gmailUser);
        }
        if (gmailAppPassword !== undefined && gmailAppPassword !== "") {
          setParts.push(`gmail_app_password = $${idx++}`);
          params.push(gmailAppPassword);
        }
        setParts.push(`schedule_enabled = $${idx++}`);
        params.push(scheduleEnabled ?? false);
        if (scheduleHour !== undefined) {
          setParts.push(`schedule_hour = $${idx++}`);
          params.push(scheduleHour);
        }
        if (scheduleTimezone !== undefined) {
          setParts.push(`schedule_timezone = $${idx++}`);
          params.push(scheduleTimezone);
        }
        params.push(1);
        await pool.query(`UPDATE export_settings SET ${setParts.join(", ")} WHERE id = $${idx}`, params);
      }
      res.json({ success: true });
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });
  return { guard };
}

export function registerExportJobRoutes(
  { guard }: Pick<Awaited<ReturnType<typeof registerExportRecipientRoutes>>, "guard">,
  app: Express
) {
  // ── Async export job: start ────────────────────────────────────────────────

  app.post("/api/export/start", guard, validateRequest(startExportInput), async (req: Request, res: Response) => {
    try {
      const exportJobResult = await startExportJob(req, res);
      if (exportJobResult.done) return exportJobResult.value;
      const { mode, fromDate, toDate, _t, job } = exportJobResult;
      return runExportJobInBackground({ mode, job, fromDate, toDate, _t });
    } catch (error: unknown) {
      return sendHttpError(res, error);
    }
  });

  // ── Async export job: poll status ──────────────────────────────────────────

  app.get("/api/export/job/:jobId", guard, async (req: Request, res: Response) => {
    try {
      const job = await getExportJob(String(req.params.jobId), "all-companies");
      if (!job) return res.status(404).json({ message: "Job not found" });
      res.json({
        status: job.status === "failed" ? "error" : job.status,
        steps: job.steps,
        error: job.error ?? undefined,
        hasZip: job.hasFile,
        zipSizeBytes: job.sizeBytes ?? undefined,
      });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  // ── Async export job: download zip ─────────────────────────────────────────

  app.get("/api/export/download/:jobId", guard, async (req: Request, res: Response) => {
    try {
      const job = await getExportJob(String(req.params.jobId), "all-companies");
      if (!job) return res.status(404).json({ message: "Job not found" });
      if (!(await sendExportJobFile(res, job.id, job.fileName))) {
        res.status(400).json({ message: "ZIP not ready" });
      }
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
  return {};
}
