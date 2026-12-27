// Extracted from ./factoryPressingReportRoutes.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import { ZodError } from "zod";
import { getActiveCompanyPermissionContext } from "../../../services/security/activeCompanyPermissionContext";
import { logger } from "../../../lib/logger";
import { canEditPressingTargets } from "../../../services/factory/pressing-report/pressingHourlyTargetRules";
import { replyToPermissionContextError } from "../../../lib/permissionContextReply";
import { sendHttpError } from "../../../lib/httpHandlers";
import {
  ReportPermissionError,
  type QueryCtx,
  MANAGER_ROLES,
} from "../../../services/factory/pressing-report/factoryPressingReportConditions";

export function handleError(res: Response, error: unknown) {
  if (error instanceof ZodError) {
    return res.status(400).json({
      code: "PRESSING_INVALID_REPORT_FILTER",
      message: "Invalid pressing history filter",
      issues: error.issues,
    });
  }
  if (replyToPermissionContextError(res, error)) return;
  if (error instanceof ReportPermissionError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  const pgErr = error as { code?: string; cause?: { code?: string } };
  if (pgErr?.code === "23505" || pgErr?.cause?.code === "23505") {
    return res.status(409).json({ code: "PRESSING_VIEW_CONFLICT", message: "A conflicting saved view already exists" });
  }
  logger.error("Pressing reporting error", { error });
  return sendHttpError(res, error, { code: "PRESSING_REPORT_FAILED", message: "Unable to load pressing history" });
}

export async function context(req: Request): Promise<QueryCtx> {
  const ctx = await getActiveCompanyPermissionContext(req);
  return {
    companyId: ctx.companyId,
    userId: ctx.userId,
    supervisor:
      (MANAGER_ROLES.has(ctx.role) && !ctx.posViewOnly) ||
      hasRolePermission(ctx.role, "restricted.view_only") ||
      hasRolePermission(ctx.role, "restricted.create_only"),
    canCorrect: canEditPressingTargets(ctx.role, ctx.posViewOnly),
  };
}
