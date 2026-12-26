import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import {
  makeReportApiGrant,
  reportUseGranted,
  type ReportApiGrant,
} from "../../services/reportBuilder/report-grant/reportGrant";
import { TemplateError } from "../../services/reportBuilder/templateAccess";
import { ReportSourceError } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { ReportImportError } from "../../services/reportBuilder/importLimits";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";
import { accountSearchSchema } from "@shared/reportBuilder/accountGroups";
import { searchReportAccounts } from "../../services/reportBuilder/accountPicker";
import { accountCursor, readAccountCursor } from "../../services/reportBuilder/reportApiCursor";
import { getDatabaseScopeRuntimeContext } from "../../services/security/databaseScopeRuntimeContext";
const active = new Set<string>();
const rate = new Map<string, { start: number; count: number }>();
const MAX_ACTIVE = 2,
  WINDOW = 60000,
  MAX_REQUESTS = 60;
function rateAllowed(key: string) {
  const now = Date.now();
  for (const [k, v] of rate) if (now - v.start >= WINDOW) rate.delete(k);
  if (!rate.has(key) && rate.size >= 1000) return false;
  const slot = rate.get(key) ?? { start: now, count: 0 };
  slot.count++;
  rate.set(key, slot);
  return slot.count <= MAX_REQUESTS;
}
/** Users without the master switch or the per-user permission see the feature as absent (404). */
async function requestPrincipal(req: Request): Promise<{ actorId: string; companyId: number } | null> {
  const actorId = req.session?.userId,
    scope = getDatabaseScopeRuntimeContext();
  if (!actorId || !scope || scope.kind !== "tenant" || !req.routeAccess) return null;
  if (!(await reportUseGranted(actorId, scope.companyId))) return null;
  return { actorId, companyId: scope.companyId };
}
function reserveRequest(principal: { actorId: string; companyId: number }, res: Response): string | null {
  const key = principal.actorId + ":" + principal.companyId;
  if (active.size >= MAX_ACTIVE || active.has(key) || !rateAllowed(key)) {
    res.status(429).json({ code: "REPORT_BUILDER_BUSY" });
    return null;
  }
  active.add(key);
  return key;
}
function respondReportError(error: unknown, res: Response): void {
  if (res.headersSent) return;
  const known =
    error instanceof TemplateError ||
    error instanceof ReportSourceError ||
    error instanceof WorksheetLayoutError ||
    error instanceof ReportImportError;
  const code = known ? error.code : "REPORT_BUILDER_FAILED";
  const statuses: Record<string, number> = {
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    CONFLICT: 409,
    ARCHIVED: 409,
    NOT_READY: 409,
    STORAGE_UNAVAILABLE: 503,
  };
  const status = statuses[code] ?? (known || error instanceof z.ZodError ? 400 : 500);
  res.status(status).json({ code, message: "Report Builder request could not be completed." });
}
export function reportAction<T extends z.ZodType>(
  schema: T,
  action: (input: z.output<T>, grant: ReportApiGrant, res: Response) => Promise<unknown>,
  readInput: (req: Request) => unknown = (req) => req.body.input
): RequestHandler {
  // Keep the middleware name stable for the declared route access manifest.
  return async function reportAction(req, res) {
    res.set({ "Cache-Control": "private, no-store", Pragma: "no-cache", "X-Content-Type-Options": "nosniff" });
    const principal = await requestPrincipal(req).catch(() => null);
    if (!principal) {
      res.status(404).json({ code: "REPORT_BUILDER_UNAVAILABLE" });
      return;
    }
    const key = reserveRequest(principal, res);
    if (!key) return;
    try {
      const grant = await makeReportApiGrant(principal.actorId, principal.companyId);
      const result = await action(schema.parse(readInput(req)), grant, res);
      if (!res.headersSent) res.json(result ?? null);
    } catch (error) {
      respondReportError(error, res);
    } finally {
      active.delete(key);
    }
  };
}
export const uploadQuerySchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  retentionDays: z
    .string()
    .regex(/^[1-9]\d{0,3}$/)
    .transform(Number)
    .refine((v) => v <= 3650)
    .optional(),
});
export const uploadBodySchema = z
  .instanceof(Buffer)
  .refine((v) => v.length > 0 && v.length <= REPORT_OUTPUT_LIMITS.bytes);
let uploading = false;
export async function reportUploadGate(req: Request, res: Response, next: import("express").NextFunction) {
  res.set("Cache-Control", "private, no-store");
  const principal = await requestPrincipal(req).catch(() => null);
  if (!principal) {
    res.status(404).json({ code: "REPORT_BUILDER_UNAVAILABLE" });
    return;
  }
  if (uploading) {
    res.status(429).json({ code: "REPORT_BUILDER_BUSY" });
    return;
  }
  uploading = true;
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      uploading = false;
    }
  };
  res.once("finish", release);
  res.once("close", release);
  try {
    await makeReportApiGrant(principal.actorId, principal.companyId);
    next();
  } catch {
    release();
    res.status(403).json({ code: "FORBIDDEN" });
  }
}
export const searchSchema = accountSearchSchema
  .omit({ after: true })
  .extend({ cursor: z.string().max(2048).nullable().default(null) })
  .strict();
export async function searchWithCursor(input: z.output<typeof searchSchema>, grant: ReportApiGrant) {
  const scope = getDatabaseScopeRuntimeContext(),
    secret = process.env.SESSION_SECRET;
  if (!scope || scope.kind !== "tenant" || !secret || secret.length < 16)
    throw new TemplateError("NOT_READY", "Account cursor unavailable");
  const { cursor, ...selection } = input;
  const identity = { actor: grant.actorId, owner: scope.companyId, ...selection };
  const page = await searchReportAccounts({ ...selection, after: readAccountCursor(secret, identity, cursor) }, grant);
  return { items: page.items, next: page.next === null ? null : accountCursor(secret, identity, page.next) };
}
