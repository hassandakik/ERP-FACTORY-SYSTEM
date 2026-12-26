import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest } from "@/lib/queryClient";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { posText } from "@/i18n/catalog/pos";

type SendOptions = {
  maxAttempts?: number;
  delayMs?: number;
  onAttempt?: (n: number) => void;
  /** Caller's useExistingRecordChangeAccess(): View Only and Create Only never send. */
  access?: Pick<ExistingRecordChangeAccess, "allowed" | "reason">;
};

/** A refused request (4xx other than timeout / rate limit) will not succeed on retry. */
function isPermanentFailure(status: number | undefined): boolean {
  return status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429;
}

// Server-side invoice PDF send with retry
export async function sendInvoicePdfWithRetry(
  voucherId: number,
  locationId: number,
  opts: SendOptions = {}
): Promise<{ ok: true } | { ok: false; message: string }> {
  const maxAttempts = opts.maxAttempts ?? 3;
  const delayMs = opts.delayMs ?? 2000;
  if (opts.access && !opts.access.allowed) return { ok: false, message: opts.access.reason ?? "" };
  let lastMessage = posText("pos.whatsappSendFailed2");
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    opts.onAttempt?.(attempt);
    try {
      const res = await apiRequest("POST", "/api/pos/send-invoice-pdf-backend", { voucherId, locationId });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true };
      lastMessage = body.message || posText("pos.whatsappSendFailedHttp", { status: res.status });
      if (isPermanentFailure(res.status)) return { ok: false, message: lastMessage };
    } catch (e) {
      // apiRequest throws on any non-2xx reply, so the HTTP status arrives here.
      const { optionalMessage, status } = getErrorDetails(e);
      lastMessage = optionalMessage || "Network error";
      if (isPermanentFailure(status)) return { ok: false, message: lastMessage };
    }
    if (attempt < maxAttempts) await new Promise((r) => setTimeout(r, delayMs * attempt));
  }
  return { ok: false, message: lastMessage };
}

// Server-side stock PDF send with retry
export async function sendStockPdfWithRetry(
  locationId: number,
  opts: SendOptions = {}
): Promise<{ ok: true } | { ok: false; message: string }> {
  const maxAttempts = opts.maxAttempts ?? 3;
  const delayMs = opts.delayMs ?? 2000;
  if (opts.access && !opts.access.allowed) return { ok: false, message: opts.access.reason ?? "" };
  let lastMessage = posText("pos.whatsappSendFailed2");
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    opts.onAttempt?.(attempt);
    try {
      const res = await apiRequest("POST", "/api/pos/send-stock-pdf-backend", { locationId });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true };
      lastMessage = body.message || posText("pos.whatsappSendFailedHttp", { status: res.status });
      if (isPermanentFailure(res.status)) return { ok: false, message: lastMessage };
    } catch (e) {
      // apiRequest throws on any non-2xx reply, so the HTTP status arrives here.
      const { optionalMessage, status } = getErrorDetails(e);
      lastMessage = optionalMessage || "Network error";
      if (isPermanentFailure(status)) return { ok: false, message: lastMessage };
    }
    if (attempt < maxAttempts) await new Promise((r) => setTimeout(r, delayMs * attempt));
  }
  return { ok: false, message: lastMessage };
}
