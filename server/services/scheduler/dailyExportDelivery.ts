import type { runDailyWhatsAppSend } from "./whatsapp-send";
import type { RetryResult } from "../../helpers/retryAsync";
import type { WaSettings } from "../whatsappSettingsStore";
import { getErrorMessage, getErrorStack } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";

export function logExportError(runId: number, err: unknown) {
  logger.error(`[DailyExport] Unexpected error in run ${runId}:`, {
    error: getErrorStack(err) || getErrorMessage(err) || err,
  });
}

export function summarizeDelivery(
  emailEnabled: boolean,
  emailSuccess: boolean,
  whatsappReady: boolean,
  waSuccess: boolean
) {
  const bothSucceeded = (!emailEnabled || emailSuccess) && (!whatsappReady || waSuccess);
  const atLeastOne = (emailEnabled && emailSuccess) || (whatsappReady && waSuccess);
  const finalStatus = bothSucceeded ? "success" : atLeastOne ? "partial_failed" : "failed";
  return finalStatus;
}

export function recordDeliveryStatus(
  waSuccess: boolean,
  waAttempts: number,
  waRes: RetryResult<Awaited<ReturnType<typeof runDailyWhatsAppSend>>>,
  waError: string | undefined
) {
  if (waSuccess) {
    logger.info(`[DailyExport] WhatsApp sent successfully (attempt ${waAttempts}).`);
  } else if (waRes.result.skipped) {
    logger.info(`[DailyExport] WhatsApp skipped: ${waError}.`);
  } else {
    logger.error(`[DailyExport] WhatsApp failed after ${waAttempts} attempt(s): ${waError}`);
  }
}

export function readDeliverySettings(waSettings: WaSettings | null, emailEnabled: boolean) {
  const whatsappReady = !!(waSettings?.enabled && waSettings?.dailyAutoSend && waSettings?.dailyRecipientId);

  logger.info(`[DailyExport] Email enabled: ${emailEnabled} | WhatsApp ready: ${whatsappReady}`);
  return whatsappReady;
}
