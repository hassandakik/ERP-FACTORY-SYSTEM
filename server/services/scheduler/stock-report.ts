import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { sendExportEmail } from "../emailService";
import { pool } from "../../db";
import { getWaSettings, sendWhatsAppFileToChatId } from "../whatsappService";
import { generateNetPositionExcel } from "../../helpers/generateNetPositionExcel";
import { releaseManagedExportAttachment } from "../../helpers/exportAttachmentSource";
import { storage } from "../../storage";
import { buildNetPositionZip, getTodayLabel } from "./daily-export";
import { shouldSendStockReport } from "./whatsapp-send";
import {
  beginScheduledWhatsAppAttachmentAttempt,
  finalizeScheduledWhatsAppOccurrence,
  finishScheduledWhatsAppAttachmentAttempt,
  logScheduledWhatsAppAttachmentResult,
  recordScheduledWhatsAppAttachmentPreparationFailure,
  recordScheduledWhatsAppAttachmentUncertain,
} from "./scheduledWhatsAppDelivery";
import { claimDueStockReport, withSchedulerPreflightTimeout } from "./claimDueStockReport";

export async function checkAndRunStockReport(): Promise<void> {
  try {
    const dueReport = await claimDueStockReport();
    if (dueReport.done) return dueReport.value;
    const { row, chatId, company, recipientKey, claim, reportDate, yearStart } = dueReport;

    const excelState = claim.attachments.find((attachment) => attachment.key === "excel");
    if (excelState?.status !== "sent") {
      let xlsBuf: Awaited<ReturnType<typeof generateNetPositionExcel>> | null = null;
      try {
        try {
          xlsBuf = await generateNetPositionExcel(row.company_id, company.name, yearStart, reportDate);
        } catch (error) {
          const attempt = await recordScheduledWhatsAppAttachmentPreparationFailure({
            claim,
            attachmentKey: "excel",
            error,
          });
          if (attempt) {
            await logScheduledWhatsAppAttachmentResult({
              claim,
              recipient: recipientKey,
              attachment: "excel",
              attempt,
              success: false,
              error,
            });
          }
        }

        if (xlsBuf) {
          const attempt = await beginScheduledWhatsAppAttachmentAttempt(claim, "excel");
          const sendPositionWorkbook = async (attachment: NonNullable<typeof xlsBuf>) => {
            if (!attempt) return;
            const xlsName = workbookName(company.name, reportDate);
            let xlsRes: Awaited<ReturnType<typeof sendWhatsAppFileToChatId>> | null = null;
            try {
              xlsRes = await sendWhatsAppFileToChatId(
                chatId,
                attachment,
                xlsName,
                "",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              );
            } catch (error) {
              await finishScheduledWhatsAppAttachmentAttempt({
                claim,
                attachmentKey: "excel",
                success: false,
                error: getErrorMessage(error),
              });
              await logScheduledWhatsAppAttachmentResult({
                claim,
                recipient: recipientKey,
                attachment: "excel",
                attempt,
                success: false,
                error,
              });
            }
            if (!xlsRes) return;
            if (xlsRes.deliveryOutcome === "uncertain") {
              await recordScheduledWhatsAppAttachmentUncertain({
                claim,
                attachmentKey: "excel",
                error: xlsRes.error,
              });
              await logScheduledWhatsAppAttachmentResult({
                claim,
                recipient: recipientKey,
                attachment: "excel",
                attempt,
                success: false,
                error: xlsRes.error,
              });
            } else {
              await finishScheduledWhatsAppAttachmentAttempt({
                claim,
                attachmentKey: "excel",
                success: xlsRes.success,
                error: xlsRes.error,
              });
              await logScheduledWhatsAppAttachmentResult({
                claim,
                recipient: recipientKey,
                attachment: "excel",
                attempt,
                success: xlsRes.success,
                error: xlsRes.error,
              });
            }
          };
          await sendPositionWorkbook(xlsBuf);
        }
      } finally {
        if (xlsBuf) await releaseManagedExportAttachment(xlsBuf);
      }
    }

    const final = await finalizeScheduledWhatsAppOccurrence(claim);
    if (final.allSent) {
      await pool.query(`UPDATE whatsapp_stock_settings SET last_sent_at = now() WHERE id = 1`);
      logger.info("[StockReport] Occurrence complete — last_sent_at updated.", {
        occurrenceKey: claim.occurrenceKey,
        recipient: recipientKey,
        result: "sent",
      });
    } else {
      logger.warn(
        "[StockReport] Occurrence incomplete — known failures remain retryable; uncertain sends stay blocked.",
        {
          occurrenceKey: claim.occurrenceKey,
          recipient: recipientKey,
          result: final.status,
          error: final.error,
        }
      );
    }
  } catch (err: unknown) {
    logger.error("[StockReport] Error:", { error: getErrorMessage(err) || err });
  }
}

// ─── Net Position Scheduled Export — all companies → WhatsApp group + email ──

export async function checkAndRunNetPositionExport(): Promise<void> {
  try {
    const r = await withSchedulerPreflightTimeout(
      "NetPositionExport settings read",
      pool.query(
        `SELECT recipient_id, frequency, send_hour, send_day_of_week,
                enabled, auto_send, last_sent_at
         FROM net_position_export_settings WHERE id = 1`
      )
    );
    if (!r.rows.length) return;
    const row = r.rows[0];

    if (!row.enabled || !row.auto_send) return;
    const resolveCfg = () => ({
      frequency: (row.frequency ?? "daily") as string,
      sendHour: (row.send_hour ?? 18) as number,
      sendDayOfWeek: (row.send_day_of_week ?? null) as number | null,
      lastSentAt: row.last_sent_at ? new Date(row.last_sent_at) : null,
    });
    const cfg = resolveCfg();

    if (!shouldSendStockReport(cfg)) return;

    const companies = await storage.getAllCompanies();
    if (!companies.length) {
      logger.info("[NetPositionExport] No companies found — skipping.");
      return;
    }

    const today = getTodayLabel();
    const year = new Date().getUTCFullYear();
    const npStart = `${year}-01-01`;
    const npEnd = today;

    logger.info(
      `[NetPositionExport] Building net position ZIP for ${companies.length} companies (${npStart}→${npEnd})…`
    );
    const zipBuf = await buildNetPositionZip(companies, npStart, npEnd);

    try {
      logger.info(`[NetPositionExport] ZIP ready (${(zipBuf.length / 1024).toFixed(0)} KB)`);

      if (row.recipient_id) {
        const rq = await pool.query("SELECT chat_id FROM whatsapp_recipients WHERE id = $1 AND active = true", [
          row.recipient_id,
        ]);
        if (rq.rows.length) {
          const chatId = rq.rows[0].chat_id as string;
          const waSettings = await getWaSettings();
          if (waSettings?.enabled) {
            const waRes = await sendWhatsAppFileToChatId(
              chatId,
              zipBuf,
              `NetPosition_AllCompanies_${today}.zip`,
              "",
              "application/zip"
            );
            const resolveWaSuccessSent = () => waRes.success ? "sent" : waRes.error;
            logger.info(`[NetPositionExport] WhatsApp: ${resolveWaSuccessSent()}`);
          } else {
            logger.info("[NetPositionExport] WhatsApp not enabled — skipping WhatsApp send.");
          }
        } else {
          logger.info(`[NetPositionExport] Recipient id=${row.recipient_id} inactive — skipping WhatsApp.`);
        }
      }
      const emailResult = await sendExportEmail(
        zipBuf,
        today,
        companies.map((company) => company.name)
      );
      logger.info(`[NetPositionExport] Email: ${emailResult.success ? "sent" : emailResult.error}`);

      await pool.query(`UPDATE net_position_export_settings SET last_sent_at = now() WHERE id = 1`);
      logger.info("[NetPositionExport] Done — last_sent_at updated.");
    } finally {
      await releaseManagedExportAttachment(zipBuf);
    }
  } catch (err: unknown) {
    logger.error("[NetPositionExport] Error:", { error: getErrorMessage(err) || err });
  }
}

function workbookName(companyName: string, reportDate: string) {
  return `NetPosition_${companyName.replace(/[^a-z0-9]/gi, "_")}_${reportDate}.xlsx`;
}
