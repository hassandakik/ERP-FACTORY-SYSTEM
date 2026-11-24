import { isReportChatId } from "../../../shared/reportBuilder/chatIdentity.ts";
import { baseUrl } from "../whatsappGreenApiTransport";
import type { ApprovedReportSender } from "./reportWhatsAppTransport";
import { receiptProvesDelivery } from "./deliveryStatusPolicy";

/** Bounded history reconciliation, not a send or an auth-fallback operation.
 * Contract: https://green-api.com/en/docs/api/journals/GetMessage/
 * Missing/delayed journal entries remain accepted, never failed/retryable.
 */
export async function readReportDeliveryReceipt(
  sender: ApprovedReportSender,
  input: { messageId: string; chatId: string; filename: string },
  signal?: AbortSignal
): Promise<boolean> {
  if (
    !sender.enabled ||
    !/^[0-9]{5,20}$/.test(sender.credentials.instanceId) ||
    !/^[A-Za-z0-9_-]{16,256}$/.test(sender.credentials.apiToken) ||
    !/^[A-Za-z0-9_.:-]{6,160}$/.test(input.messageId) ||
    !isReportChatId(input.chatId) ||
    !/^report-\d{4}-\d{2}-\d{2}\.xlsx$/.test(input.filename)
  )
    return false;
  try {
    const deadline = AbortSignal.timeout(10000);
    const response = await fetch(baseUrl(sender.credentials.instanceId, sender.credentials.apiToken, "getMessage"), {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chatId: input.chatId, idMessage: input.messageId }),
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
    if (!response.ok || !response.body || Number(response.headers.get("Content-Length") ?? "0") > 65536) {
      await response.body?.cancel();
      return false;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        length += next.value.byteLength;
        if (length > 65536) {
          await reader.cancel();
          return false;
        }
        chunks.push(next.value);
      }
    } finally {
      reader.releaseLock();
    }
    const raw: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return receiptProvesDelivery(raw, input);
  } catch {
    // Never log a provider URL, token, raw response or message body.
    return false;
  }
}
