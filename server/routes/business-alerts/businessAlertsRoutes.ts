import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { pool } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { runAlertChecks } from "./businessAlertsRoutesHelpers";
import { getSessionUserId } from "../../lib/requestContext";
export { runAlertChecks } from "./businessAlertsRoutesHelpers";

const runChecksInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
// The handlers parseInt the id themselves.
const alertActionInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

// ── Route registration ─────────────────────────────────────────────────────────
export function registerBusinessAlertRoutes(app: Express) {
  // GET /api/business-alerts — list alerts for current company
  app.get("/api/business-alerts", requireAuth, async (req, res) => {
    try {
      const role = req.session.currentRole ?? "";
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      if (!["Admin", "Developer", "Owner", "Manager"].includes(role)) {
        return res.status(403).json({ message: "Access denied" });
      }
      const { status } = req.query;
      const params: unknown[] = [companyId];
      let query = `SELECT * FROM business_alerts WHERE company_id = $1`;
      if (status && typeof status === "string") {
        query += ` AND status = $2`;
        params.push(status);
      }
      query += ` ORDER BY created_at DESC LIMIT 200`;
      const result = await pool.query(query, params);
      res.json(result.rows);
    } catch (e: unknown) {
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  // GET /api/business-alerts/summary — open alert counts by severity
  app.get("/api/business-alerts/summary", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const result = await pool.query(
        `SELECT severity, COUNT(*) AS count
         FROM business_alerts
         WHERE company_id = $1 AND status = 'open'
         GROUP BY severity`,
        [companyId]
      );
      const summary: Record<string, number> = { critical: 0, warning: 0, info: 0 };
      for (const row of result.rows) {
        summary[row.severity] = parseInt(row.count, 10);
      }
      res.json(summary);
    } catch (e: unknown) {
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  // POST /api/business-alerts/run-checks — trigger checks manually
  app.post("/api/business-alerts/run-checks", requireAuth, validateRequest(runChecksInput), async (req, res) => {
    try {
      if (!isPrivilegedRole(req.session.currentRole)) {
        return res.status(403).json({ message: "Access denied" });
      }
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      await runAlertChecks(companyId);
      res.json({ ok: true, message: "Alert checks completed" });
    } catch (e: unknown) {
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  // POST /api/business-alerts/:id/dismiss
  app.post(
    "/api/business-alerts/:id/dismiss",
    requireAuth,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(alertActionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const userId = getSessionUserId(req);
        const id = parseInt(req.params.id);
        await pool.query(
          `UPDATE business_alerts
         SET status = 'dismissed', dismissed_by = $1
         WHERE id = $2 AND company_id = $3`,
          [userId, id, companyId]
        );
        res.json({ ok: true });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // POST /api/business-alerts/:id/resolve
  app.post(
    "/api/business-alerts/:id/resolve",
    requireAuth,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(alertActionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const id = parseInt(req.params.id);
        await pool.query(
          `UPDATE business_alerts
         SET status = 'resolved', resolved_at = NOW()
         WHERE id = $1 AND company_id = $2`,
          [id, companyId]
        );
        res.json({ ok: true });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // POST /api/business-alerts/:id/reopen
  app.post("/api/business-alerts/:id/reopen", requireAuth, validateRequest(alertActionInput), async (req, res) => {
    try {
      const role = req.session.currentRole ?? "";
      if (!["Admin", "Developer"].includes(role)) {
        return res.status(403).json({ message: "Access denied" });
      }
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const id = parseInt(req.params.id);
      await pool.query(
        `UPDATE business_alerts
         SET status = 'open', dismissed_by = NULL, resolved_at = NULL
         WHERE id = $1 AND company_id = $2`,
        [id, companyId]
      );
      res.json({ ok: true });
    } catch (e: unknown) {
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });
}
