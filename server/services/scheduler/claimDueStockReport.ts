// Extracted from ./stock-report.ts
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { pool } from "../../db";
import { sendWhatsAppFileToChatId } from "../whatsappService";
import { generateStockPdf } from "../../helpers/generateStockPdf";
import { releaseManagedExportAttachment } from "../../helpers/exportAttachmentSource";
import { storage } from "../../storage";
import { shouldSendStockReport } from "./whatsapp-send";
import {
  beginScheduledWhatsAppAttachmentAttempt,
  claimRetryableScheduledWhatsAppOccurrence,
  claimScheduledWhatsAppOccurrence,
  finishScheduledWhatsAppAttachmentAttempt,
  logScheduledWhatsAppAttachmentResult,
  recordScheduledWhatsAppAttachmentPreparationFailure,
  recordScheduledWhatsAppAttachmentUncertain,
} from "./scheduledWhatsAppDelivery";

const SCHEDULER_PREFLIGHT_TIMEOUT_MS = 20_000;

function getNewYorkLocalDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
}

export async function withSchedulerPreflightTimeout<T>(label: string, operation: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${SCHEDULER_PREFLIGHT_TIMEOUT_MS}ms`)),
      SCHEDULER_PREFLIGHT_TIMEOUT_MS
    );
    timer.unref();
  });

  try {
    return await Promise.race([operation, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function claimDueStockReport() {
  const context = await loadStockReportContext();
  if (context.done) return context;
  const { row, chatId, company, cfg } = context;
  const recipientKey = `recipient:${row.recipient_id}:chat:${chatId}`;
  let claim = await claimRetryableScheduledWhatsAppOccurrence({
    jobType: "stock_report",
    companyId: row.company_id,
    recipientKey,
    recipientChatId: chatId,
  });

  if (!claim) {
    if (!shouldSendStockReport(cfg)) return { done: true as const, value: undefined };
    claim = await claimScheduledWhatsAppOccurrence({
      jobType: "stock_report",
      companyId: row.company_id,
      recipientKey,
      recipientChatId: chatId,
      scheduledLocalDate: getNewYorkLocalDate(),
      scheduledLocalHour: cfg.sendHour,
      attachmentKeys: ["pdf", "excel"],
    });
  }

  if (!claim?.acquired) {
    if (claim) {
      logger.info("[StockReport] Occurrence already owned or completed — skipping.", {
        occurrenceKey: claim.occurrenceKey,
        recipient: recipientKey,
        result: claim.status,
      });
    }
    return { done: true as const, value: undefined };
  }

  const reportDate = claim.scheduledLocalDate;
  const yearStart = `${reportDate.slice(0, 4)}-01-01`;
  logger.info("[StockReport] Scheduled occurrence claimed.", {
    occurrenceKey: claim.occurrenceKey,
    recipient: recipientKey,
    companyId: row.company_id,
    localScheduledDate: claim.scheduledLocalDate,
    localScheduledHour: claim.scheduledLocalHour,
  });

  const pdfState = claim.attachments.find((attachment) => attachment.key === "pdf");
  if (pdfState?.status !== "sent") {
    const generatePdf = async () => {
      let pdfBuf: Awaited<ReturnType<typeof generateStockPdf>>["buffer"] | null = null;
      try {
        let generated: Awaited<ReturnType<typeof generateStockPdf>> | null;
        try {
          generated = await generateStockPdf(row.company_id, company.name, undefined, undefined, true);
          pdfBuf = generated.buffer;
        } catch (error) {
          const attempt = await recordScheduledWhatsAppAttachmentPreparationFailure({
            claim,
            attachmentKey: "pdf",
            error,
          });
          if (attempt) {
            await logScheduledWhatsAppAttachmentResult({
              claim,
              recipient: recipientKey,
              attachment: "pdf",
              attempt,
              success: false,
              error,
            });
          }
          generated = null;
        }

        if (pdfBuf && generated) {
          const maxAllowedPages = Math.ceil(generated.rowCount / 20) + 5;
          if (generated.pageCount > maxAllowedPages) {
            const error = `PDF safety guard rejected ${generated.pageCount} pages for ${generated.rowCount} rows`;
            const attempt = await recordScheduledWhatsAppAttachmentPreparationFailure({
              claim,
              attachmentKey: "pdf",
              error,
            });
            if (attempt) {
              await logScheduledWhatsAppAttachmentResult({
                claim,
                recipient: recipientKey,
                attachment: "pdf",
                attempt,
                success: false,
                error,
              });
            }
          } else {
            const attempt = await beginScheduledWhatsAppAttachmentAttempt(claim, "pdf");
            const sendStockPdf = async (attachment: NonNullable<typeof pdfBuf>) => {
              if (!attempt) return;
              const pdfName = `Stock_${company.name.replace(/[^a-z0-9]/gi, "_")}_${reportDate}.pdf`;
              let pdfRes: Awaited<ReturnType<typeof sendWhatsAppFileToChatId>> | null = null;
              try {
                pdfRes = await sendWhatsAppFileToChatId(chatId, attachment, pdfName, "", "application/pdf");
              } catch (error) {
                // Exceptions here occur before the upload helper can classify a
                // provider response, so this is a known local/pre-dispatch failure.
                await finishScheduledWhatsAppAttachmentAttempt({
                  claim,
                  attachmentKey: "pdf",
                  success: false,
                  error: getErrorMessage(error),
                });
                await logScheduledWhatsAppAttachmentResult({
                  claim,
                  recipient: recipientKey,
                  attachment: "pdf",
                  attempt,
                  success: false,
                  error,
                });
              }

              if (!pdfRes) return;
              if (pdfRes.deliveryOutcome === "uncertain") {
                await recordScheduledWhatsAppAttachmentUncertain({
                  claim,
                  attachmentKey: "pdf",
                  error: pdfRes.error,
                });
                await logScheduledWhatsAppAttachmentResult({
                  claim,
                  recipient: recipientKey,
                  attachment: "pdf",
                  attempt,
                  success: false,
                  error: pdfRes.error,
                });
              } else {
                // Do not wrap persistence after a provider success in the
                // send-failure catch. If this write fails, leaving "sending"
                // is safer than converting an accepted file into a retryable failure.
                await finishScheduledWhatsAppAttachmentAttempt({
                  claim,
                  attachmentKey: "pdf",
                  success: pdfRes.success,
                  error: pdfRes.error,
                });
                await logScheduledWhatsAppAttachmentResult({
                  claim,
                  recipient: recipientKey,
                  attachment: "pdf",
                  attempt,
                  success: pdfRes.success,
                  error: pdfRes.error,
                });
              }
            };
            await sendStockPdf(pdfBuf);
          }
        }
      } finally {
        if (pdfBuf) await releaseManagedExportAttachment(pdfBuf);
      }
    };
    await generatePdf();
  }
  return { done: false as const, row, chatId, company, recipientKey, claim, reportDate, yearStart };
}

async function loadStockReportContext() {
  const r = await withSchedulerPreflightTimeout(
    "StockReport settings read",
    pool.query(
      `SELECT company_id, recipient_id, auto_send, enabled,
                frequency, send_hour, send_day_of_week, last_sent_at
         FROM whatsapp_stock_settings WHERE id = 1`
    )
  );
  if (!r.rows.length) return { done: true as const, value: undefined };
  const row = r.rows[0];

  if (!row.enabled || !row.auto_send) return { done: true as const, value: undefined };
  if (!row.company_id || !row.recipient_id) return { done: true as const, value: undefined };

  const cfg = stockSchedule(row);

  const rq = await pool.query("SELECT chat_id FROM whatsapp_recipients WHERE id = $1 AND active = true", [
    row.recipient_id,
  ]);
  if (!rq.rows.length) {
    logger.info("[StockReport] Recipient inactive — skipping.");
    return { done: true as const, value: undefined };
  }
  const chatId = rq.rows[0].chat_id as string;

  const allCompanies = await storage.getAllCompanies();
  const company = allCompanies.find((candidate) => candidate.id === row.company_id);
  if (!company) {
    logger.info(`[StockReport] Company ${row.company_id} not found.`);
    return { done: true as const, value: undefined };
  }

  return { done: false as const, row, chatId, company, cfg };
}

function stockSchedule(row: import("pg").QueryResultRow) {
  return {
    frequency: (row.frequency ?? "daily") as string,
    sendHour: (row.send_hour ?? 18) as number,
    sendDayOfWeek: (row.send_day_of_week ?? null) as number | null,
    lastSentAt: row.last_sent_at ? new Date(row.last_sent_at) : null,
  };
}
