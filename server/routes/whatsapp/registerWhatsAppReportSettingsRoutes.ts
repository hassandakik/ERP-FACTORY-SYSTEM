// Extracted from ./registerWhatsAppReportTriggerRoutes.ts
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { requireAuth, requireRole } from "../../auth";
import { pool } from "../../db";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

/** Integer settings the handlers pass straight to pg, which accepts numbers or numeric strings. */
export const intish = z.union([z.number(), z.string()]).nullable().optional();

// Sent in full by client/src/pages/settings/useStockReportSectionState.ts.
const stockSettingsInput = {
  query: emptyQuery,
  body: z.strictObject({
    companyId: intish,
    recipientId: intish,
    autoSend: z.boolean().nullable().optional(),
    enabled: z.boolean().nullable().optional(),
    frequency: z.string().nullable().optional(),
    sendHour: intish,
    sendDayOfWeek: intish,
  }),
} satisfies RequestSchemas;

const npSettingsInput = {
  query: emptyQuery,
  body: z.strictObject({
    recipientId: intish,
    frequency: z.string().nullable().optional(),
    sendHour: intish,
    sendDayOfWeek: intish,
    enabled: z.boolean().nullable().optional(),
    autoSend: z.boolean().nullable().optional(),
  }),
} satisfies RequestSchemas;

// The settings rows hold the Green API credentials and the schedules that
// decide what is sent to which group: Admin, Developer and Owner only, for
// reads too, like the rest of the export center (requireRole always admits
// Developer; it is listed for the route manifest).
const settingsAdmins = requireRole("Admin", "Developer", "Owner");

export function registerWhatsAppReportSettingsRoutes(app: Express) {
  app.get("/api/whatsapp/stock-settings", requireAuth, settingsAdmins, async (_req, res) => {
    try {
      const r = await pool.query(
        `SELECT id, company_id, recipient_id, auto_send, enabled,
                frequency, send_hour, send_day_of_week, last_sent_at
         FROM whatsapp_stock_settings ORDER BY id LIMIT 1`
      );
      if (!r.rows.length) {
        return res.json({
          companyId: null,
          recipientId: null,
          autoSend: false,
          enabled: false,
          frequency: "daily",
          sendHour: 18,
          sendDayOfWeek: 1,
          lastSentAt: null,
        });
      }
      const row = r.rows[0];
      res.json({
        companyId: row.company_id,
        recipientId: row.recipient_id,
        autoSend: row.auto_send,
        enabled: row.enabled,
        frequency: row.frequency ?? "daily",
        sendHour: row.send_hour ?? 18,
        sendDayOfWeek: row.send_day_of_week ?? 1,
        lastSentAt: row.last_sent_at ?? null,
      });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  app.put(
    "/api/whatsapp/stock-settings",
    requireAuth,
    settingsAdmins,
    validateRequest(stockSettingsInput),
    async (req, res) => {
      try {
        const { companyId, recipientId, autoSend, enabled, frequency, sendHour, sendDayOfWeek } = req.body as Record<
          string,
          unknown
        >;
        await pool.query(
          `INSERT INTO whatsapp_stock_settings (id, company_id, recipient_id, auto_send, enabled, frequency, send_hour, send_day_of_week)
         VALUES (1, $1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
           company_id       = EXCLUDED.company_id,
           recipient_id     = EXCLUDED.recipient_id,
           auto_send        = EXCLUDED.auto_send,
           enabled          = EXCLUDED.enabled,
           frequency        = EXCLUDED.frequency,
           send_hour        = EXCLUDED.send_hour,
           send_day_of_week = EXCLUDED.send_day_of_week`,
          [
            companyId ?? null,
            recipientId ?? null,
            autoSend ?? false,
            enabled ?? false,
            frequency ?? "daily",
            sendHour ?? 18,
            sendDayOfWeek ?? null,
          ]
        );
        res.json({ message: "Saved" });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // ── Net Position Scheduled Export Settings ──────────────────────────────────

  app.get("/api/whatsapp/np-settings", requireAuth, settingsAdmins, async (_req, res) => {
    try {
      const r = await pool.query(
        `SELECT npe.id, npe.recipient_id, npe.frequency, npe.send_hour, npe.send_day_of_week,
                npe.enabled, npe.auto_send, npe.last_sent_at,
                wr.name AS recipient_name
           FROM net_position_export_settings npe
           LEFT JOIN whatsapp_recipients wr ON wr.id = npe.recipient_id
          WHERE npe.id = 1`
      );
      if (!r.rows.length) {
        return res.json({
          recipientId: null,
          recipientName: null,
          frequency: "daily",
          sendHour: 18,
          sendDayOfWeek: 1,
          enabled: false,
          autoSend: false,
          lastSentAt: null,
        });
      }
      const row = r.rows[0];
      res.json({
        recipientId: row.recipient_id,
        recipientName: row.recipient_name ?? null,
        frequency: row.frequency ?? "daily",
        sendHour: row.send_hour ?? 18,
        sendDayOfWeek: row.send_day_of_week ?? 1,
        enabled: row.enabled ?? false,
        autoSend: row.auto_send ?? false,
        lastSentAt: row.last_sent_at ?? null,
      });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  app.put(
    "/api/whatsapp/np-settings",
    requireAuth,
    settingsAdmins,
    validateRequest(npSettingsInput),
    async (req, res) => {
      try {
        const { recipientId, frequency, sendHour, sendDayOfWeek, enabled, autoSend } = req.body as Record<
          string,
          unknown
        >;
        await pool.query(
          `INSERT INTO net_position_export_settings
           (id, recipient_id, frequency, send_hour, send_day_of_week, enabled, auto_send)
         VALUES (1, $1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET
           recipient_id     = EXCLUDED.recipient_id,
           frequency        = EXCLUDED.frequency,
           send_hour        = EXCLUDED.send_hour,
           send_day_of_week = EXCLUDED.send_day_of_week,
           enabled          = EXCLUDED.enabled,
           auto_send        = EXCLUDED.auto_send`,
          [
            recipientId ?? null,
            frequency ?? "daily",
            sendHour ?? 18,
            sendDayOfWeek ?? null,
            enabled ?? false,
            autoSend ?? false,
          ]
        );
        res.json({ message: "Saved" });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}
