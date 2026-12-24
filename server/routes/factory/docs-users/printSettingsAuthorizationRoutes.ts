import type { Express } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";

import { requireAuth } from "../../../auth";
import { emptyQuery, validateRequest } from "../../../lib/validateRequest";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getActiveCompanyPermissionContext } from "../../../services/security/activeCompanyPermissionContext";
import { findPrintSettingsApprover } from "../../../services/factory/printSettingsApprover";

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

        const approverId = await findPrintSettingsApprover(context.companyId, username, password);
        if (approverId) {
          logger.info("Factory print settings authorized", {
            userId: context.userId,
            companyId: context.companyId,
            approverId,
          });
          // No session mutation, impersonation, cookie, or general Factory admin override.
          return res.json({ authorized: true });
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
