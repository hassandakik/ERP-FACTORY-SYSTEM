/**
 * Simple pressing access, identical in setup to Ground Scan:
 * the owner grants Factory → Stock Entry → Pressing Machines permission.
 * Each allowed operator is automatically tracked by authenticated user ID.
 * Machines and assignment IDs are internal referential keys only.
 *
 * Old supervisor machine/assignment/target management APIs are intentionally
 * retired; existing rows and audit history are retained.
 */
import { isRoleIn, READ_ONLY_ROLES } from "@shared/roleGroups";
import type { Express, Request, Response } from "express";

import { db } from "../../db";
import { requireAuth } from "../../auth";

import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";

import { logger } from "../../lib/logger";
import { validateRequest } from "../../lib/validateRequest";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { replyToPermissionContextError } from "../../lib/permissionContextReply";
import { sendHttpError } from "../../lib/httpHandlers";
import { AccessError, currentAssignment, activateInput } from "../../services/factory/pressingMachineAssignment";
import { activatePressingMachine } from "../../services/factory/activatePressingMachine";

function sendError(res: Response, error: unknown) {
  if (error instanceof AccessError) return res.status(error.status).json({ code: error.code, message: error.message });
  if (replyToPermissionContextError(res, error)) return;
  logger.error("Pressing access initialization failed", { error });
  return sendHttpError(res, error, {
    code: "PRESSING_ACCESS_FAILED",
    message: "Unable to initialize pressing access. Retry without losing existing scans.",
  });
}
export function registerFactoryPressingMachineManagementRoutes(app: Express) {
  app.get("/api/factory/pressing-machines/me", requireAuth, async (req: Request, res: Response) => {
    try {
      const ctx = await getActiveCompanyPermissionContext(req);
      return res.json({
        companyId: ctx.companyId,
        userId: ctx.userId,
        // Company-wide dashboard and scanner for Admin, Owner and Developer.
        canManage: isPrivilegedRole(ctx.role) && !ctx.posViewOnly,
        // Read-only accounts must not auto-activate a station or capture scans.
        // This mirrors the POST /activate role guard and the global write policy.
        canScan: !ctx.posViewOnly && !isRoleIn(READ_ONLY_ROLES, ctx.role),
        assignment: await db.transaction(async (tx) => currentAssignment(ctx.companyId, ctx.userId, tx)),
      });
    } catch (error) {
      return sendError(res, error);
    }
  });

  app.post("/api/factory/pressing-machines/activate", requireAuth, validateRequest(activateInput), async (req, res) => {
    try {
      const ctx = await getActiveCompanyPermissionContext(req);
      if (ctx.posViewOnly || isRoleIn(READ_ONLY_ROLES, ctx.role))
        throw new AccessError(403, "PRESSING_WRITE_DENIED", "Your account is not permitted to scan");
      const data = await activatePressingMachine({ ctx, sessionUsername: req.session.username });
      return res.json({ companyId: ctx.companyId, userId: ctx.userId, assignment: data });
    } catch (error) {
      return sendError(res, error);
    }
  });
}
