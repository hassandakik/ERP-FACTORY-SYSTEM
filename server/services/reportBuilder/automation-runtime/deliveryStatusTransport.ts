import { isReportChatId } from "../../../../shared/reportBuilder/chatIdentity.ts";
import { baseUrl } from "../../whatsappGreenApiTransport";
import type { ApprovedReportSender } from "../automation-grant/reportWhatsAppTransport";
import { receiptProvesDelivery, type ReceiptIdentity } from "./deliveryStatusPolicy";

const RECEIPT_BYTE_LIMIT = 65536;

function validReceiptRequest(sender: ApprovedReportSender, input: ReceiptIdentity): boolean {
  return (
    sender.enabled &&
    /^[0-9]{5,20}$/.test(sender.credentials.instanceId) &&
    /^[A-Za-z0-9_-]{16,256}$/.test(sender.credentials.apiToken) &&
    /^[A-Za-z0-9_.:-]{6,160}$/.test(input.messageId) &&
    isReportChatId(input.chatId) &&
    /^report-\d{4}-\d{2}-\d{2}\.xlsx$/.test(input.filename)
  );
}

/** Enforce the stream limit even when Content-Length is absent or inaccurate. */
async function readReceiptBody(response: Response): Promise<unknown> {
  if (!response.ok || !response.body || Number(response.headers.get("Content-Length") ?? "0") > RECEIPT_BYTE_LIMIT) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.byteLength;
      if (length > RECEIPT_BYTE_LIMIT) {
        await reader.cancel();
        return null;
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** Bounded history reconciliation, not a send or an auth-fallback operation.
 * Contract: https://green-api.com/en/docs/api/journals/GetMessage/
 * Missing/delayed journal entries remain accepted, never failed/retryable.
 */
export async function readReportDeliveryReceipt(
  sender: ApprovedReportSender,
  input: ReceiptIdentity,
  signal?: AbortSignal
): Promise<boolean> {
  if (!validReceiptRequest(sender, input)) return false;
  try {
    const deadline = AbortSignal.timeout(10000);
    const response = await fetch(baseUrl(sender.credentials.instanceId, sender.credentials.apiToken, "getMessage"), {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chatId: input.chatId, idMessage: input.messageId }),
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
    return receiptProvesDelivery(await readReceiptBody(response), input);
  } catch {
    // Never log a provider URL, token, raw response or message body.
    return false;
  }
}
