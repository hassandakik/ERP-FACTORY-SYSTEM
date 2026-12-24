import type { Express } from "express";
import rateLimit from "express-rate-limit";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { users, userCompanyRoles } from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";

import { requireAuth } from "../../../auth";
import { db } from "../../../db";
import { emptyQuery, validateRequest } from "../../../lib/validateRequest";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getActiveCompanyPermissionContext } from "../../../services/security/activeCompanyPermissionContext";
import { chooseActiveCompanyRole } from "../../../services/security/activeCompanyPermissionPolicy";
import { verifyLoginPassword } from "../../helpers/passwordHelpers";

const input = {
  query: emptyQuery,
  body: z.union([
    z.strictObject({}),
    z.strictObject({ username: z.string().trim().min(1).max(191), password: z.string().min(1).max(500) }),
  ]),
};

const approvalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.body?.username,
  handler: (_req, res) =>
    res.status(429).json({ message: "Too many printer authorization attempts. Try again later." }),
});

export function registerPrintSettingsAuthorizationRoutes(app: Express) {
  app.post(
    "/api/factory/print-settings-authorize",
    requireAuth,
    validateRequest(input),
    approvalRateLimiter,
    async (req, res) => {
      try {
        const context = await getActiveCompanyPermissionContext(req);
        res.setHeader("Cache-Control", "no-store");
        if (hasRolePermission(context.role, "company.privileged")) return res.json({ authorized: true });
        const { username, password } = req.body;
        if (!username || !password) return res.json({ authorized: false });

        const [approver] = await db
          .select({ id: users.id, active: users.active, password: users.password })
          .from(users)
          .where(eq(users.username, username))
          .limit(1);
        const passwordValid = await verifyLoginPassword(password, approver?.password);
        if (approver?.active && passwordValid) {
          const roles = await db
            .select({ companyId: userCompanyRoles.companyId, role: userCompanyRoles.role })
            .from(userCompanyRoles)
            .where(eq(userCompanyRoles.userId, approver.id));
          const role = chooseActiveCompanyRole(context.companyId, roles)?.role;
          if (hasRolePermission(role, "company.privileged")) {
            logger.info("Factory print settings authorized", {
              userId: context.userId,
              companyId: context.companyId,
              approverId: approver.id,
            });
            // No session mutation, impersonation, cookie, or general Factory admin override.
            return res.json({ authorized: true });
          }
        }
        return res
          .status(403)
          .json({ message: "Invalid credentials or approver lacks privileged access to this company." });
      } catch (error) {
        return sendHttpError(res, error);
      }
    }
  );
}
