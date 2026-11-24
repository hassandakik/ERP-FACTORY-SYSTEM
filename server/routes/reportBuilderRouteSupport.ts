import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { makeReportApiGrant, type ReportApiGrant } from "../services/reportBuilder/reportGrant";
import { TemplateError } from "../services/reportBuilder/templateAccess";
import { ReportSourceError } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { ReportImportError } from "../services/reportBuilder/importLimits";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";
import { accountSearchSchema } from "@shared/reportBuilder/accountGroups";
import { searchReportAccounts } from "../services/reportBuilder/accountPicker";
import { accountCursor, readAccountCursor } from "../services/reportBuilder/reportApiCursor";
import { getDatabaseScopeRuntimeContext } from "../services/security/databaseScopeRuntimeContext";
import { pilotActorEnabled } from "../services/reportBuilder/pilotPolicy";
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
export function reportAction<T extends z.ZodType>(
  schema: T,
  action: (input: z.output<T>, grant: ReportApiGrant, res: Response) => Promise<unknown>,
  readInput: (req: Request) => unknown = (req) => req.body.input
): RequestHandler {
  return async function reportAction(req, res) {
    res.set({ "Cache-Control": "private, no-store", Pragma: "no-cache", "X-Content-Type-Options": "nosniff" });
    const actor = req.session?.userId,
      scope = getDatabaseScopeRuntimeContext();
    if (!actor || !pilotActorEnabled(actor) || !scope || scope.kind !== "tenant" || !req.routeAccess) {
      res.status(404).json({ code: "REPORT_BUILDER_UNAVAILABLE" });
      return;
    }
    const key = actor + ":" + scope.companyId;
    if (active.size >= MAX_ACTIVE || active.has(key) || !rateAllowed(key)) {
      res.status(429).json({ code: "REPORT_BUILDER_BUSY" });
      return;
    }
    active.add(key);
    try {
      const grant = await makeReportApiGrant(actor, scope.companyId);
      const input = schema.parse(readInput(req));
      const result = await action(input, grant, res);
      if (!res.headersSent) res.json(result ?? null);
    } catch (error) {
      if (res.headersSent) return;
      const known =
        error instanceof TemplateError ||
        error instanceof ReportSourceError ||
        error instanceof WorksheetLayoutError ||
        error instanceof ReportImportError;
      const code = known ? error.code : "REPORT_BUILDER_FAILED";
      const status =
        code === "FORBIDDEN"
          ? 403
          : code === "NOT_FOUND"
            ? 404
            : code === "CONFLICT" || code === "ARCHIVED" || code === "NOT_READY"
              ? 409
              : known || error instanceof z.ZodError
                ? 400
                : 500;
      res.status(status).json({ code, message: "Report Builder request could not be completed." });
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
  const actor = req.session?.userId,
    scope = getDatabaseScopeRuntimeContext();
  if (!actor || !pilotActorEnabled(actor) || !scope || scope.kind !== "tenant" || !req.routeAccess) {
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
    await makeReportApiGrant(actor, scope.companyId);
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
