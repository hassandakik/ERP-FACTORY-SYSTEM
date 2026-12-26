/**
 * Sends a confirmed AI-chat stock transfer to POST /api/stock-transfers on
 * this server, so the normal route's permission, location and validation
 * middleware all apply to it.
 */
import type { Request } from "express";
import { fetchErp } from "../../services/aiAgent/erpRequest";

export function forwardStockTransfer(req: Request, body: Record<string, unknown>): Promise<Response> {
  return fetchErp(req, { method: "POST", path: "/api/stock-transfers", body });
}
