// Extracted from ./whatsappRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { requireAuth, requireRole } from "../../auth";
import { pool } from "../../db";
import { requireExportAccess } from "../../lib/permissionMiddleware";
import { logger } from "../../lib/logger";
import { storage } from "../../storage";
import { getWaSettings, sendWhatsAppFileToChatId } from "../../services/whatsappService";
import { generateNetPositionExcel } from "../../helpers/generateNetPositionExcel";
import { sendExportEmail } from "../../services/emailService";
import { triggerDailyWhatsAppSendNow } from "../../services/scheduler";
import { invalidExportDateRange } from "../../services/export-excel/workbook";
import { ZipArchive } from "archiver";
import { getClientDate } from "../../lib/dateUtils";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { registerWhatsAppReportSettingsRoutes, intish } from "./registerWhatsAppReportSettingsRoutes";

// The handler keeps invalidExportDateRange for the YYYY-MM-DD checks.
const triggerWhatsAppExportInput = {
  query: emptyQuery,
  body: z.strictObject({ fromDate: z.string().optional(), toDate: z.string().optional() }),
} satisfies RequestSchemas;

const sendNpAllNowInput = {
  query: emptyQuery,
  body: z.strictObject({ recipientId: intish }),
} satisfies RequestSchemas;

// Sending through the company WhatsApp account needs the named export permission.
const whatsappSend = requireExportAccess("exp_whatsapp_send");

export function registerWhatsAppReportTriggerRoutes(app: Express) {
  // ── Stock + Net Position Report Settings ────────────────────────────────────

  registerWhatsAppReportSettingsRoutes(app);

  // ── Send Net Position (all companies) to group + email NOW ──────────────────
  // Full export of every company: owners/administrators only (Developer is always admitted by requireRole).
  app.post(
    "/api/daily-export/trigger-whatsapp",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(triggerWhatsAppExportInput),
    async (req, res) => {
      const { fromDate, toDate } = req.body as { fromDate?: string; toDate?: string };
      const invalidDate = invalidExportDateRange(fromDate, toDate);
      if (invalidDate) return res.status(400).json({ message: invalidDate });
      // Respond immediately — building the full ZIP and sending it can take >30 s for large
      // company sets, which would timeout the browser request.  The result is recorded in
      // daily_export_runs and is visible in the Backup Status card (auto-refreshes every 15 s).
      res.json({ started: true, message: "WhatsApp export started. Check Backup Status below for the result." });

      // Run the actual work asynchronously after the response is sent
      triggerDailyWhatsAppSendNow(fromDate || undefined, toDate || undefined)
        .then((r) => logger.info(`[ManualWhatsApp] Completed: ${r.message}`))
        .catch((e) => logger.error(`[ManualWhatsApp] Failed: ${getErrorMessage(e)}`));
    }
  );

  app.post(
    "/api/whatsapp/send-np-all-now",
    requireAuth,
    whatsappSend,
    validateRequest(sendNpAllNowInput),
    async (req, res) => {
      const _t = Date.now();
      const _uid = req.session.userId;
      const _cid = req.session.currentCompanyId;
      try {
        logger.info("whatsapp send-np-all-now started", {
          module: "whatsapp",
          action: "sendNpAllNow",
          userId: _uid,
          companyId: _cid,
        });
        const { recipientId: reqRecipientId } = req.body as Record<string, unknown>;

        const allCompanies = await storage.getAllCompanies();
        if (!allCompanies.length) return res.status(400).json({ message: "No companies found" });

        const today = getClientDate(req);
        const year = new Date(today).getFullYear();
        const npStart = `${year}-01-01`;
        const npEnd = today;

        // Build ZIP
        const zipBuf = await new Promise<Buffer>((resolve, reject) => {
          const chunks: Buffer[] = [];
          const arc = new ZipArchive({ zlib: { level: 6 } });
          arc.on("data", (chunk: Buffer) => chunks.push(chunk));
          arc.on("end", () => resolve(Buffer.concat(chunks)));
          arc.on("error", reject);

          void (async () => {
            for (const company of allCompanies) {
              try {
                const buf = await generateNetPositionExcel(company.id, company.name, npStart, npEnd);
                const safe = company.name.replace(/[^a-z0-9]/gi, "_");
                arc.append(Buffer.isBuffer(buf) ? buf : Buffer.from(buf), {
                  name: `NetPosition_${safe}_${npEnd}.xlsx`,
                });
              } catch (e: unknown) {
                logger.error(`[NpAllNow] Failed for ${company.name}:`, { error: getErrorMessage(e) });
              }
            }
            await arc.finalize();
          })().catch(reject);
        });

        const messages: string[] = [];

        // WhatsApp send
        const recipientId = reqRecipientId ? parseInt(String(reqRecipientId)) : null;
        const sessCompanyId = req.session.currentCompanyId;
        if (recipientId) {
          const rq = await pool.query(
            "SELECT chat_id FROM whatsapp_recipients WHERE id = $1 AND active = true AND company_id = $2",
            [recipientId, sessCompanyId]
          );
          if (rq.rows.length) {
            const chatId = rq.rows[0].chat_id as string;
            const waSettings = await getWaSettings();
            if (waSettings?.enabled) {
              const waRes = await sendWhatsAppFileToChatId(
                chatId,
                zipBuf,
                `NetPosition_AllCompanies_${today}.zip`,
                `Net Position Report — All Companies\nPeriod: ${npStart} → ${npEnd}`,
                "application/zip"
              );
              messages.push(`WhatsApp: ${waRes.success ? "sent" : waRes.error}`);
            } else {
              messages.push("WhatsApp not enabled");
            }
          } else {
            messages.push("WhatsApp recipient not found or inactive");
          }
        } else {
          messages.push("No WhatsApp group selected");
        }

        // Email send
        const emailResult = await sendExportEmail(
          zipBuf,
          today,
          allCompanies.map((c) => c.name)
        );
        const resolveMessagesEmailEmailResult = () => messages.push(`Email: ${emailResult.success ? "sent" : emailResult.error || "failed"}`);
        resolveMessagesEmailEmailResult();
        logger.info("whatsapp send-np-all-now succeeded", {
          module: "whatsapp",
          action: "sendNpAllNow",
          userId: _uid,
          companyId: _cid,
          durationMs: Date.now() - _t,
        });
        res.json({ message: messages.join(" | ") });
      } catch (err: unknown) {
        logger.error("whatsapp send-np-all-now failed", {
          module: "whatsapp",
          action: "sendNpAllNow",
          userId: _uid,
          companyId: _cid,
          durationMs: Date.now() - _t,
          error: err,
        });
        logger.error("[NpAllNow] Error:", { error: getErrorMessage(err) || err });
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}
