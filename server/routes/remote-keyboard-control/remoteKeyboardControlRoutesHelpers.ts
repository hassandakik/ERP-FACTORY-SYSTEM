// Extracted from ./remoteKeyboardControlRoutes.ts
import type { Request, Response } from "express";
import { requireActionAccess } from "../../lib/permissionMiddleware";
import { getSessionRole, getSessionUserId, getSessionUsername } from "../../lib/requestContext";
import {
  RemoteKeyboardControlError,
  type RemoteKeyboardAuthorization,
  type RemoteKeyboardCommand,
  type RemoteKeyboardCommandResult,
} from "../../services/remote-keyboard-command/remoteKeyboardCommandService";
import { isRemoteControlControllerRole } from "../../services/remote-control-session/remoteControlSessionService";
import { writeRemoteSupportAudit } from "../../services/remote-support-audit/remoteSupportAuditService";

import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../lib/validateRequest";
import { sendHttpError } from "../../lib/httpHandlers";

export const sessionParams = z.strictObject({ sessionId: stringParam });
export const authorizationInput = {
  params: sessionParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

// The keyboard command service checks the type, text and key and answers with its own codes.
export const keyboardCommandInput = {
  params: sessionParams,
  query: emptyQuery,
  body: z.strictObject({
    type: z.string().optional(),
    text: z.string().optional(),
    key: z.string().optional(),
    shiftKey: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

export const keyboardResultInput = {
  params: z.strictObject({ sessionId: stringParam, commandId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    tabId: z.string().optional(),
    status: z.string().optional(),
    reason: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;
export const keyboardPermission = requireActionAccess("remote_support_keyboard");

export function sessionUserId(req: Request): string {
  const value = getSessionUserId(req);
  return value === null || value === undefined ? "" : String(value);
}

export function sessionUsername(req: Request): string {
  return getSessionUsername(req) || sessionUserId(req);
}

export function passwordConfirmedAt(req: Request): number | null {
  const value = (req.session as { passwordConfirmedAt?: unknown }).passwordConfirmedAt;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function requireController(req: Request, res: Response): boolean {
  if (!isRemoteControlControllerRole(getSessionRole(req))) {
    res.status(403).json({ message: "Access denied." });
    return false;
  }
  return true;
}

export function serializeAuthorization(authorization: RemoteKeyboardAuthorization | null) {
  if (!authorization) return null;
  return {
    ...authorization,
    authorizedAt: new Date(authorization.authorizedAt).toISOString(),
    expiresAt: new Date(authorization.expiresAt).toISOString(),
  };
}

export function serializeCommand(command: RemoteKeyboardCommand) {
  return { ...command, createdAt: new Date(command.createdAt).toISOString() };
}

export function serializeResult(result: RemoteKeyboardCommandResult) {
  return { ...result, completedAt: new Date(result.completedAt).toISOString() };
}

export function handleError(error: unknown, res: Response): void {
  if (error instanceof RemoteKeyboardControlError) {
    const { retryAfterMs } = error;
    if (typeof retryAfterMs === "number" && Number.isFinite(retryAfterMs)) {
      // Refusing fast is only useful if the controller knows when to resume.
      res.setHeader("Retry-After", String(Math.ceil(retryAfterMs / 1000)));
      res.status(error.statusCode).json({ code: error.code, message: error.message, retryAfterMs });
      return;
    }
    res.status(error.statusCode).json({ code: error.code, message: error.message });
    return;
  }
  sendHttpError(res, error, { message: "Unable to manage keyboard control." });
}

export function respondAuditUnavailable(res: Response): void {
  res.status(503).json({
    code: "REMOTE_SUPPORT_AUDIT_UNAVAILABLE",
    message: "Remote support auditing is temporarily unavailable. Keyboard control remains blocked.",
  });
}

export async function auditOrBlock(
  input: Parameters<typeof writeRemoteSupportAudit>[0],
  res: Response
): Promise<boolean> {
  try {
    await writeRemoteSupportAudit(input);
    return true;
  } catch {
    respondAuditUnavailable(res);
    return false;
  }
}
