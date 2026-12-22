/**
 * Sends a confirmed AI-chat stock transfer to POST /api/stock-transfers on
 * this server, so the normal route's permission, location and validation
 * middleware all apply to it.
 *
 * The request carries the user's session cookie, so it must also carry that
 * session's CSRF token: without it the CSRF guard refuses the transfer with
 * 403. A timeout stops a stuck transfer holding the chat request open.
 */
import type { Request } from "express";

/** How long the forwarded stock-transfer request may take before it is abandoned. */
const STOCK_TRANSFER_FORWARD_TIMEOUT_MS = 60_000;

export function forwardStockTransfer(req: Request, body: Record<string, unknown>): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Cookie: req.headers.cookie || "",
  };
  if (typeof req.session.csrfToken === "string" && req.session.csrfToken) {
    headers["X-CSRF-Token"] = req.session.csrfToken;
  }
  return fetch(`http://localhost:${process.env.PORT || 5000}/api/stock-transfers`, {
    method: "POST",
    signal: AbortSignal.timeout(STOCK_TRANSFER_FORWARD_TIMEOUT_MS),
    headers,
    body: JSON.stringify(body),
  });
}
