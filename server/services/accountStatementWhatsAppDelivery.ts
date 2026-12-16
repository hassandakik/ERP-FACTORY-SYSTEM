// Manual account statements must stay on the instance used for the saved recipient.
import FormDataLib from "form-data";
import { getStrictGreenMainInstanceState } from "./whatsappGreenApiInstance";
import {
  baseUrl,
  getGreenApiHost,
  isExplicitGreenApiUploadRejection,
  requestGreenApiUpload,
} from "./whatsappGreenApiTransport";
import type { WaSettings } from "./whatsappSettingsStore";

export type StatementReceiptStatus =
  "accepted" | "pending" | "sent" | "delivered" | "read" | "failed" | "yellowCard" | "unknown";
export type StatementUploadResult = {
  success: boolean;
  mode: "upload";
  error?: string;
  uncertain?: boolean;
  messageId?: string;
  senderInstanceId?: string;
};

const validMessageId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_.:-]{6,160}$/.test(value);
const validChatId = (value: string) => /^(?:[0-9]+(?:-[0-9]+)?@(c[.]us|g[.]us)|[0-9]+@lid)$/.test(value);

/** GREEN API calls used here; tests replace these entries instead of mocking modules. */
export const statementDeliveryTransport = {
  getStrictGreenMainInstanceState,
  requestGreenApiUpload,
  getGreenApiHost,
  isExplicitGreenApiUploadRejection,
  baseUrl,
};

const failure = (error: string, uncertain = false): StatementUploadResult => ({
  success: false,
  mode: "upload",
  error,
  ...(uncertain ? { uncertain } : {}),
});

async function checkBeforeUpload(settings: WaSettings, chatId: string, bytes: Buffer) {
  if (!settings.enabled || !settings.instanceId || !settings.apiToken)
    return failure("The configured WhatsApp sender is disabled or missing credentials.");
  if (!validChatId(chatId))
    return failure("The saved WhatsApp recipient is invalid. Choose the correct contact or group again.");
  const state = await statementDeliveryTransport.getStrictGreenMainInstanceState(
    settings.instanceId,
    settings.apiToken
  );
  if (state !== "authorized") {
    return failure(
      "The configured WhatsApp sender is not ready (" +
        state +
        "). Open GREEN API and check this instance before sending. No statement was submitted."
    );
  }
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.subarray(0, 4).toString("ascii") !== "%PDF")
    return failure("Statement PDF is empty or invalid. No statement was submitted.");
  return null;
}

async function uploadStatementPdf(settings: WaSettings, form: FormDataLib) {
  const transport = statementDeliveryTransport;
  const body = form.getBuffer(),
    headers = form.getHeaders();
  let response = await transport.requestGreenApiUpload(settings, body, headers);
  let reply = await response.text();
  // The documented explicit rejection is safe to retry on the universal
  // media host, but never on a different sender or after an ambiguous result.
  if (
    response.status === 200 &&
    transport.isExplicitGreenApiUploadRejection(reply) &&
    transport.getGreenApiHost(settings.instanceId, true) !== "https://media.greenapi.com"
  ) {
    response = await transport.requestGreenApiUpload(settings, body, headers, true);
    reply = await response.text();
  }
  return { response, reply };
}

function readUploadReply(settings: WaSettings, response: Response, reply: string): StatementUploadResult {
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      return failure("GREEN API rejected the configured sender credentials. Reconnect that WhatsApp instance.");
    const uncertain = response.status >= 500 || response.status === 408 || response.status === 429;
    return failure(
      "GREEN API returned HTTP " +
        response.status +
        (uncertain ? ". Outcome unknown; check the queue before retrying." : ". Check the sender and saved recipient."),
      uncertain
    );
  }
  if (statementDeliveryTransport.isExplicitGreenApiUploadRejection(reply))
    return failure("GREEN API rejected the PDF upload.");
  let id: unknown;
  try {
    id = JSON.parse(reply)?.idMessage;
  } catch {
    /* no confirmed acknowledgement */
  }
  if (!validMessageId(id))
    return failure("GREEN API did not return a valid message ID. Check the queue before retrying.", true);
  return { success: true, mode: "upload", messageId: id, senderInstanceId: settings.instanceId };
}

export async function sendAccountStatementPdfExact(
  settings: WaSettings,
  chatId: string,
  bytes: Buffer,
  fileName: string,
  caption: string
): Promise<StatementUploadResult> {
  const refused = await checkBeforeUpload(settings, chatId, bytes);
  if (refused) return refused;
  try {
    const form = new FormDataLib();
    form.append("chatId", chatId);
    if (caption) form.append("caption", caption);
    form.append("file", bytes, { filename: fileName, contentType: "application/pdf" });
    const { response, reply } = await uploadStatementPdf(settings, form);
    return readUploadReply(settings, response, reply);
  } catch {
    // A timed-out upload can already have reached the provider. Never resend.
    return failure("WhatsApp upload outcome is unknown. Check GREEN API before retrying.", true);
  }
}

/** Read the original sender's outgoing document receipt without resending.
 * GREEN API journal entries may take up to two minutes to appear.
 */
export async function readAccountStatementWhatsAppReceipt(
  settings: WaSettings,
  chatId: string,
  messageId: string
): Promise<StatementReceiptStatus> {
  const resolveSettingsInstanceIdResult = resolveSettingsInstanceId(settings, chatId, messageId);
  if (resolveSettingsInstanceIdResult !== undefined) return resolveSettingsInstanceIdResult;
  try {
    const response = await fetch(
      statementDeliveryTransport.baseUrl(settings.instanceId, settings.apiToken, "getMessage"),
      {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId, idMessage: messageId }),
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!response.ok) {
      await response.body?.cancel();
      return response.status === 400 || response.status === 404 ? "accepted" : "unknown";
    }
    const entry = await response.json();
    if (
      entry?.type !== "outgoing" ||
      entry.typeMessage !== "documentMessage" ||
      entry.idMessage !== messageId ||
      entry.chatId !== chatId ||
      entry.sendByApi !== true ||
      entry.isDeleted === true ||
      entry.isEdited === true
    )
      return "unknown";
    switch (entry.statusMessage) {
      case "pending":
      case "sent":
      case "delivered":
      case "read":
      case "failed":
      case "yellowCard":
        return entry.statusMessage;
      default:
        return "unknown";
    }
  } catch {
    return "unknown";
  }
}

function resolveSettingsInstanceId(settings: WaSettings, chatId: string, messageId: string) {
  if (!settings.instanceId || !settings.apiToken || !validChatId(chatId) || !validMessageId(messageId))
    return "unknown";
}
