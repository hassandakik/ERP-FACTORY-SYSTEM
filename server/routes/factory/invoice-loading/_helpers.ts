/**
 * Shared state and helpers for the factoryInvoiceLoadingRoutes routes.
 *
 * Extracted verbatim from the former single-file factoryInvoiceLoadingRoutes.ts.
 */
import type { Request } from "express";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

// ── Helpers ────────────────────────────────────────────────────────────────────

export function getCompanyId(req: Request): number | null {
  return resolveActiveCompanyId(req);
}
