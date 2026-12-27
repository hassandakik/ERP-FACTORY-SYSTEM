// Extracted from ./whatsappFastSendRoutes.ts to keep that module under the source-size cap.
import type { Request } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { deleteFastAttachment, storeFastAttachment } from "../../services/fastAttachments";
import { getGreenApiHost } from "../../services/whatsappService";

const FAST_ATTACHMENT_TTL_MS = 60 * 60 * 1000;

const FAST_SEND_TIMEOUT_MS = 12_000;

type GreenApiCredentials = {
  instanceId: string;
  apiToken: string;
};

type FastUrlAttempt =
  { success: true } | { success: false; status?: number; body?: string; error: string; uncertain?: boolean };

function trimBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

export function resolvePublicBaseUrl(req: Request): string | null {
  const configured = process.env.WHATSAPP_PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL;
  if (configured?.trim()) return trimBaseUrl(configured);

  const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim();
  const forwardedHost = String(req.headers["x-forwarded-host"] || "")
    .split(",")[0]
    .trim();
  const protocol = forwardedProto || req.protocol || "https";
  const host = forwardedHost || req.get("host") || "";
  if (!host) return null;

  const hostname = host.split(":")[0]?.toLowerCase();
  if (!hostname || hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
    return null;
  }

  return `${protocol}://${host}`;
}

export function isGreenApiQuotaFailure(status: number | undefined, body: string | undefined): boolean {
  if (status === 466) return true;
  return /QUOTE_EXCEEDED|CORRESPONDENTS_QUOTE_EXCEEDED|CORRESPONDENTS_QUOTA_EXCEEDED/i.test(body || "");
}

export function formatGreenApiFailure(attempt: FastUrlAttempt, uploadError?: string): string {
  if (!attempt.success && isGreenApiQuotaFailure(attempt.status, attempt.body)) {
    if (/correspondents|only send or receive messages/i.test(attempt.body || "")) {
      return "Green API blocked this WhatsApp group because the configured Developer plan has reached its monthly chat limit. The ERP also tried its fallback delivery path. Configure/upgrade an instance that is allowed to message this group.";
    }
    return "Green API monthly quota has been reached. The ERP also tried its fallback delivery path, but the provider still blocked the send.";
  }
  if (uploadError) return uploadError;
  if (!attempt.success) return attempt.error;
  return "";
}

export async function sendFileByUrlAttempt({
  publicBaseUrl,
  settings,
  chatId,
  buffer,
  fileName,
  caption,
  contentType,
}: {
  publicBaseUrl: string;
  settings: GreenApiCredentials;
  chatId: string;
  buffer: Buffer;
  fileName: string;
  caption: string;
  contentType: string;
}): Promise<FastUrlAttempt> {
  const token = await storeFastAttachment({ buffer, fileName, contentType }, FAST_ATTACHMENT_TTL_MS);
  const fileUrl = `${publicBaseUrl}/api/whatsapp/fast-file/${token}`;
  const apiUrl = `${getGreenApiHost(settings.instanceId)}/waInstance${settings.instanceId}/sendFileByUrl/${settings.apiToken}`;
  const startedAt = Date.now();

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chatId, urlFile: fileUrl, fileName, caption }),
      signal: AbortSignal.timeout(FAST_SEND_TIMEOUT_MS),
    });

    if (!response.ok) {
      const body = await response.text();
      const uncertain = response.status >= 500 || response.status === 408 || response.status === 429;
      if (!uncertain) await deleteFastAttachment(token);
      return {
        success: false,
        status: response.status,
        body,
        error: uncertain
          ? "WhatsApp URL send outcome is unknown. Check the group or GREEN API queue before retrying."
          : `Green API ${response.status}: ${body}`,
        uncertain,
      };
    }

    const reply = (await response.json().catch(() => null)) as { idMessage?: unknown } | null;
    if (typeof reply?.idMessage !== "string" || !reply.idMessage.trim()) {
      return {
        success: false,
        error: "Green API did not return a message ID. Check the group or queue before retrying.",
        uncertain: true,
      };
    }
    logger.info("[WA fast send] Green API accepted queued URL delivery", {
      chatId,
      fileName,
      instanceId: settings.instanceId,
      size: buffer.length,
      durationMs: Date.now() - startedAt,
    });
    return { success: true };
  } catch (error: unknown) {
    // The request may have been accepted; keep the attachment until its TTL.
    const message = "WhatsApp URL send outcome is unknown. Check the group or GREEN API queue before retrying.";
    logger.error("[WA fast send] URL delivery failed", {
      chatId,
      fileName,
      instanceId: settings.instanceId,
      size: buffer.length,
      durationMs: Date.now() - startedAt,
      error: getErrorMessage(error),
    });
    return { success: false, error: message, uncertain: true };
  }
}
