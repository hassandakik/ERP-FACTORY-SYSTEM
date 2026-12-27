import { replyToPermissionContextError } from "../../../lib/permissionContextReply";
import type { Request, Response } from "express";
import { HttpError } from "../../../lib/httpError";
import { logger } from "../../../lib/logger";
import { getActiveCompanyPermissionContext } from "../../../services/security/activeCompanyPermissionContext";
import { assertMasterBaleAccess } from "../../../services/factory/masterBaleManagement";
import { sendHttpError } from "../../../lib/httpHandlers";

export function masterBaleRouteFailure(res: Response, error: unknown) {
  if (replyToPermissionContextError(res, error)) return;
  if (error instanceof HttpError) return res.status(error.statusCode).json({ message: error.message });
  const pgError = error as { code?: string; cause?: { code?: string; message?: string }; message?: string };
  const code = pgError?.cause?.code ?? pgError?.code;
  if (code === "40001" || code === "40P01") {
    return res.status(409).json({ message: "Stock changed concurrently. Refresh and retry the same request." });
  }
  if (code === "23514" && (pgError?.cause?.message ?? pgError?.message ?? "").includes("exceed master bale capacity")) {
    return res.status(409).json({ message: "The requested sacks exceed the remaining master bale weight." });
  }
  logger.error("Master bale operation failed", { error });
  return sendHttpError(res, error, { message: "Unable to complete master bale operation." });
}

export async function masterBaleRouteContext(req: Request, expectedCompanyId: number, write = false) {
  const ctx = await getActiveCompanyPermissionContext(req);
  assertMasterBaleAccess(ctx, expectedCompanyId, write);
  return ctx;
}
