import { isReportChatId } from "../../../../shared/reportBuilder/chatIdentity.ts";
import FormDataLib from "form-data";
import { requestGreenApiUpload, type GreenApiCredentials } from "../../whatsappGreenApiTransport";
import { XLSX_CONTENT_TYPE, artifactDigest } from "./generatedArtifact";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";

export type ReportSendOutcome =
  { outcome: "accepted"; messageId: string } | { outcome: "failed" | "uncertain"; code: string };
export interface ApprovedReportSender {
  // Resolved by a trusted company-specific adapter. Never fallback to another instance.
  credentials: GreenApiCredentials;
  enabled: boolean;
}
interface WorkbookUpload {
  chatId: string;
  bytes: Buffer;
  sha256: string;
  filename: string;
  reportingDate: string;
}

export function classifyUploadResponse(status: number, messageId: unknown): ReportSendOutcome {
  if (status >= 200 && status < 300) {
    return typeof messageId === "string" && /^[A-Za-z0-9_.:-]{6,160}$/.test(messageId)
      ? { outcome: "accepted", messageId }
      : { outcome: "uncertain", code: "MESSAGE_ID_MISSING" };
  }
  if ([400, 401, 403, 404, 413, 415, 422].includes(status)) return { outcome: "failed", code: "HTTP_" + status };
  return { outcome: "uncertain", code: "AMBIGUOUS_HTTP_RESPONSE" };
}

function validWorkbookUpload(input: WorkbookUpload): boolean {
  if (!isReportChatId(input.chatId) || !Buffer.isBuffer(input.bytes)) return false;
  if (!input.bytes.length || input.bytes.length > REPORT_OUTPUT_LIMITS.bytes) return false;
  return (
    artifactDigest(input.bytes) === input.sha256 &&
    /^report-\d{4}-\d{2}-\d{2}\.xlsx$/.test(input.filename) &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.reportingDate)
  );
}

export async function sendReportWorkbook(
  sender: ApprovedReportSender,
  input: WorkbookUpload
): Promise<ReportSendOutcome> {
  if (
    !sender.enabled ||
    !sender.credentials.instanceId ||
    !sender.credentials.apiToken ||
    !validWorkbookUpload(input)
  ) {
    return { outcome: "failed", code: "PREFLIGHT_REJECTED" };
  }
  let response: Response;
  try {
    const form = new FormDataLib();
    form.append("chatId", input.chatId);
    form.append("caption", "Report " + input.reportingDate);
    form.append("file", input.bytes, { filename: input.filename, contentType: XLSX_CONTENT_TYPE });
    // Use the existing low-level single upload, not the auth-fallback helper.
    response = await requestGreenApiUpload(sender.credentials, form.getBuffer(), form.getHeaders());
  } catch {
    return { outcome: "uncertain", code: "UPLOAD_OUTCOME_UNKNOWN" };
  }
  const body = response.ok ? ((await response.json().catch(() => null)) as { idMessage?: unknown } | null) : null;
  return classifyUploadResponse(response.status, body?.idMessage);
}
