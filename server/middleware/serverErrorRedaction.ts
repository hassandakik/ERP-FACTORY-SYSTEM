/**
 * Keeps internal error text out of 500 responses.
 *
 * Many route handlers answer a caught error with
 * `res.status(500).json({ message: getErrorMessage(e) })`, which would send
 * SQL text, constraint names or stack details to the browser. In production
 * this guard rewrites every 500 JSON body: the internal fields are logged with
 * the request id and replaced by a generic message the user can quote
 * (requestId). Other fields (for example `code`) pass through untouched.
 * Deliberate 4xx/502/503 answers are left alone. Outside production the body is
 * unchanged so developers and tests still see the real message.
 */
import type { NextFunction, Request, Response } from "express";
import { logger } from "../lib/logger";

/** requestLogger assigns the id it logs and returns as X-Request-Id. */
interface RequestWithId extends Request {
  requestId?: string;
}

export const SERVER_ERROR_MESSAGE = "An unexpected error occurred. Please try again.";
const INTERNAL_KEYS = ["message", "error", "details", "detail", "stack", "sql", "cause", "hint"] as const;

type Body = Record<string, unknown>;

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
  return { body: { ...safe, message: SERVER_ERROR_MESSAGE, ...(requestId ? { requestId } : {}) }, leaked };
}

export function serverErrorRedaction(options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? process.env.NODE_ENV === "production";
  return function redactServerErrors(req: Request, res: Response, next: NextFunction): void {
    if (!enabled) return next();
    const json = res.json.bind(res);
    res.json = (body?: unknown) => {
      if (res.statusCode !== 500) return json(body);
      const taggedRequest: RequestWithId = req;
      const requestId = taggedRequest.requestId;
      const { body: safe, leaked } = redactServerErrorBody(body, requestId);
      if (leaked && Object.keys(leaked).length && leaked.message !== SERVER_ERROR_MESSAGE) {
        logger.error("Redacted 500 response", {
          module: "server",
          action: "serverErrorRedaction",
          requestId,
          method: req.method,
          path: req.path,
          error: leaked,
        });
      }
      return json(safe);
    };
    next();
  };
}
