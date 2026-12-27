/**
 * Keeps internal error text out of 500 responses.
 *
 * Many route handlers answer a caught error with
 * `res.status(500).json({ message: getErrorMessage(e) })`, which would send
 * SQL text, constraint names or stack details to the browser. In production
 * this guard rewrites every 500 JSON body: the internal fields are logged with
 * the request id and replaced by a generic message the user can quote
 * (requestId). Other fields (for example `code`) pass through untouched.
 * A refusal written for the user keeps its text (lib/explainedError.ts), with
 * the request id added. Deliberate 4xx/502/503 answers are left alone, unless
 * their text is a failed SQL query. Every error answer is also counted for the
 * administrator's list of frequent errors (lib/refusedRequests.ts). Outside production the body is
 * unchanged so developers and tests still see the real message.
 */
import type { NextFunction, Request, Response } from "express";
import { isRecord } from "@shared/typeGuards";
import { isExplainedText } from "../lib/explainedError";
import { resolveActiveCompanyId } from "../routes/helpers/resolveActiveCompanyId";
import { logger } from "../lib/logger";
import { recordRefusedRequest } from "../lib/refusedRequests";

/** requestLogger assigns the id it logs and returns as X-Request-Id. */
interface RequestWithId extends Request {
  requestId?: string;
}

export const SERVER_ERROR_MESSAGE = "An unexpected error occurred. Please try again.";
const INTERNAL_KEYS = ["message", "error", "details", "detail", "stack", "sql", "cause", "hint"] as const;

type Body = Record<string, unknown>;

const withRequestId = (body: Body, requestId: string | undefined): Body => (requestId ? { ...body, requestId } : body);

export function redactServerErrorBody(
  body: unknown,
  requestId: string | undefined
): { body: unknown; leaked: Body | null } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { body, leaked: null };
  const safe: Body = { ...(body as Body) };
  const leaked: Body = {};
  for (const key of INTERNAL_KEYS) {
    if (key in safe) {
      leaked[key] = safe[key];
      delete safe[key];
    }
  }
  return { body: withRequestId({ ...safe, message: SERVER_ERROR_MESSAGE }, requestId), leaked };
}

const holdsSqlText = (body: unknown): boolean =>
  isRecord(body) && [body.message, body.error].some((text) => typeof text === "string" && /^Failed query:/.test(text));

/** The body to send: internal text removed, the request id added to a 500. */
function safeErrorBody(req: RequestWithId, status: number, body: unknown): unknown {
  if (status !== 500 && !holdsSqlText(body)) return body;
  const { requestId } = req;
  const context = { module: "server", action: "serverErrorRedaction", requestId, method: req.method, path: req.path };
  if (isRecord(body) && isExplainedText(body.message ?? body.error)) {
    logger.error("Explained error response", { ...context, status, error: body.message ?? body.error });
    return withRequestId(body, requestId);
  }
  const { body: safe, leaked } = redactServerErrorBody(body, requestId);
  if (leaked && Object.keys(leaked).length && leaked.message !== SERVER_ERROR_MESSAGE) {
    logger.error("Redacted error response", { ...context, status, error: leaked });
  }
  return safe;
}

export function serverErrorRedaction(options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? process.env.NODE_ENV === "production";
  return function redactServerErrors(req: Request, res: Response, next: NextFunction): void {
    const json = res.json.bind(res);
    res.json = (body?: unknown) => {
      if (res.statusCode < 400) return json(body);
      const sent = enabled ? safeErrorBody(req, res.statusCode, body) : body;
      if (isRecord(sent)) {
        const companyId = req.session ? resolveActiveCompanyId(req) : null;
        recordRefusedRequest({ companyId, status: res.statusCode, message: sent.message ?? sent.error });
      }
      return json(sent);
    };
    next();
  };
}
