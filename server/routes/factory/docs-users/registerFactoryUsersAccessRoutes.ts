import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db, pool } from "../../../db";
import { requireAuth, requirePasswordConfirmation } from "../../../auth";
import { privilegedMutationRateLimit } from "../../../middleware/privilegedEndpointSecurity";
import { companies, factoryUserPageAccess, factoryUserProfiles, userCompanyRoles } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { validateRequest } from "../../../lib/validateRequest";
import * as schema from "./factoryUsersWriteSchemas";
import { revokeUserCompanySessions } from "../../../services/security/credentialVersionService";

import {
  canManageFactoryUsers,
  loadCompanyMembership,
  requesterIsDeveloper,
} from "../../../services/factory/docs-users/usersAccessRoutesLoadCompanyMembership";
import { registerFactoryUserWriteRoutes } from "./registerFactoryUserWriteRoutes";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

import { loadOwnFactoryAccess } from "../../../services/factory/docs-users/loadOwnFactoryAccess";
import { loadFactoryUsers } from "../../../services/factory/docs-users/loadFactoryUsers";

export function registerFactoryUsersAccessRoutes(app: Express) {
  // ───────────────────────────────────────────────
  // Factory User Management
  // ───────────────────────────────────────────────

  app.get("/api/factory/users", requireAuth, async (req: Request, res: Response) => {
    try {
      // Factory user management is tenant scoped. Never use a cached/pinned
      // company different from the authenticated request company here; Phase 3
      // RLS and the application boundary must agree on the same tenant.
      const companyId = req.session.currentCompanyId;
      const currentRole = req.session.currentRole;
      const requestRole = req.user?.role;
      if (!companyId) return sendNoCompanySelected(res);
      if (!canManageFactoryUsers(currentRole, requestRole)) {
        return res.status(403).json({ message: "Only Admin or Owner can manage users" });
      }

      res.json(await loadFactoryUsers({ companyId, currentRole, requestRole }));
    } catch (error: unknown) {
      logger.error("Error fetching factory users:", { error });
      sendHttpError(res, error);
    }
  });

  registerFactoryUserWriteRoutes(app);

  app.delete(
    "/api/factory/users/:userId",
    requireAuth,
    privilegedMutationRateLimit,
    requirePasswordConfirmation,
    validateRequest(schema.removeFactoryUserInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        const currentRole = req.session.currentRole;
        const requestRole = req.user?.role;
        const sessionUserId = req.session.userId;
        if (!companyId) return sendNoCompanySelected(res);
        if (!canManageFactoryUsers(currentRole, requestRole)) {
          return res.status(403).json({ message: "Only Admin or Owner can manage users" });
        }

        const { userId } = req.params;
        if (userId === sessionUserId) {
          return res.status(400).json({ message: "You cannot remove your own account" });
        }

        const membership = await loadCompanyMembership(userId, companyId);
        if (!membership) return res.status(404).json({ message: "User not found in this company" });
        if (hasRolePermission(membership.role, "system.developer") && !requesterIsDeveloper(currentRole, requestRole)) {
          return res.status(403).json({ message: "Cannot remove this account" });
        }

        // Removing a user from one tenant must never delete their global identity
        // or memberships in other tenants. Only current-company rows are removed.
        await db.transaction(async (tx) => {
          await tx
            .delete(factoryUserPageAccess)
            .where(and(eq(factoryUserPageAccess.companyId, companyId), eq(factoryUserPageAccess.userId, userId)));
          await tx
            .delete(factoryUserProfiles)
            .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, userId)));
          await tx
            .delete(userCompanyRoles)
            .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, userId)));
        });
        await revokeUserCompanySessions(pool, userId, companyId);
        res.json({ message: "User access removed from this company" });
      } catch (error: unknown) {
        logger.error("Error removing factory user:", { error });
        sendHttpError(res, error);
      }
    }
  );

  app.get("/api/factory/my-access", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      const currentCompanyId = req.session.currentCompanyId;
      const pinnedFactoryId = req.session.factoryCompanyId;
      const cachedFactoryName = req.session.factoryCompanyName;
      const role = req.session.currentRole;

      if (!currentCompanyId || !userId) return res.status(400).json({ message: "No company or user" });

      // A pinned factory company is only a cache hint. It can never widen the
      // authenticated tenant context. Cross-company fallback to the first active
      // factory used to let a normal session discover/use another tenant.
      if (pinnedFactoryId === currentCompanyId && cachedFactoryName && hasRolePermission(role, "company.privileged")) {
        res.set("Cache-Control", "private, max-age=120");
        return res.json({
          fullAccess: true,
          pageKeys: [],
          hasErpAccess: true,
          hasFactoryAccess: true,
          hiddenCostFields: [],
          hideAllCosts: false,
          companyId: currentCompanyId,
          companyName: cachedFactoryName,
        });
      }

      const [current] = await db
        .select({ id: companies.id, name: companies.name, companyType: companies.companyType })
        .from(companies)
        .where(eq(companies.id, currentCompanyId))
        .limit(1);
      if (!current) return res.status(404).json({ message: "Company not found" });

      const companyId = current.id;
      const companyName = current.name;
      if (current.companyType === "factory") {
        req.session.factoryCompanyId = companyId;
        req.session.factoryCompanyName = companyName;
      } else {
        delete req.session.factoryCompanyId;
        delete req.session.factoryCompanyName;
      }

      if (hasRolePermission(role, "company.privileged")) {
        res.set("Cache-Control", "private, max-age=120");
        return res.json({
          fullAccess: true,
          pageKeys: [],
          hasErpAccess: true,
          hasFactoryAccess: true,
          hiddenCostFields: [],
          hideAllCosts: false,
          companyId,
          companyName,
        });
      }

      const { cacheControl, effective, hasErpAccess, hasFactoryAccess, hiddenCostFields, hideAllCosts } =
        await loadOwnFactoryAccess({ companyId, userId, role });
      res.set("Cache-Control", cacheControl);
      res.json({
        ...effective,
        hasErpAccess,
        hasFactoryAccess,
        hiddenCostFields,
        hideAllCosts,
        companyId,
        companyName,
      });
    } catch (error: unknown) {
      logger.error("Error fetching my access:", { error });
      sendHttpError(res, error);
    }
  });
}
