import type { Request } from "express";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

/** The Factory company the request acts for, or null when the session has none. */
export function companyIdFor(req: Request): number | null {
  const value = resolveActiveCompanyId(req);
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
/** A positive safe integer parsed from a route parameter or body field, else null. */
export function positiveInt(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
