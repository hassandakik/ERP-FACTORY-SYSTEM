// Extracted from ./registerFactoryUsersAccessRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db, pool } from "../../../db";
import { requireAuth, requirePasswordConfirmation } from "../../../auth";
import { privilegedMutationRateLimit } from "../../../middleware/privilegedEndpointSecurity";
import { users } from "@shared/schema";
import { eq } from "drizzle-orm";
import { validateRequest } from "../../../lib/validateRequest";
import * as schema from "./factoryUsersWriteSchemas";
import { revokeUserCompanySessions, revokeUserSessions } from "../../../services/security/credentialVersionService";
import { normalizeAssignableFactoryPageKeys } from "@shared/factoryPermissionCatalog";
import {
  canManageFactoryUsers,
  loadCompanyMembership,
  requesterIsDeveloper,
} from "./usersAccessRoutesLoadCompanyMembership";
import {
  createFactoryUser,
  newFactoryUserCredentialError,
  planFactoryUserUpdate,
  rejectFactoryUserUpdate,
  updateFactoryUser,
} from "./factoryUserWriteTransactions";

export function registerFactoryUserWriteRoutes(app: Express) {
  app.post(
    "/api/factory/users",
    requireAuth,
    privilegedMutationRateLimit,
    requirePasswordConfirmation,
    validateRequest(schema.createFactoryUserInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        const currentRole = req.session.currentRole;
        const requestRole = req.user?.role;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (!canManageFactoryUsers(currentRole, requestRole)) {
          return res.status(403).json({ message: "Only Admin or Owner can manage users" });
        }

        const { username, password, displayName, pageAccess, hasErpAccess, hasFactoryAccess } = req.body;
        const credentialError = newFactoryUserCredentialError(username, password);
        if (credentialError) {
          return res.status(400).json({ message: credentialError });
        }

        const existing = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
        if (existing.length > 0) {
          return res.status(400).json({ message: "Username already exists" });
        }

        const normalizedPageAccess = normalizeAssignableFactoryPageKeys(pageAccess);

        const newUser = await createFactoryUser(companyId, req.body, normalizedPageAccess);

        const { password: _password, ...userWithoutPassword } = newUser;
        res.status(201).json({
          ...userWithoutPassword,
          displayName: displayName || username,
          hasErpAccess: hasErpAccess ?? true,
          hasFactoryAccess: hasFactoryAccess ?? true,
          pageAccess: normalizedPageAccess,
        });
      } catch (error: unknown) {
        logger.error("Error creating factory user:", { error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.put(
    "/api/factory/users/:userId",
    requireAuth,
    privilegedMutationRateLimit,
    requirePasswordConfirmation,
    validateRequest(schema.updateFactoryUserInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        const currentRole = req.session.currentRole;
        const requestRole = req.user?.role;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (!canManageFactoryUsers(currentRole, requestRole)) {
          return res.status(403).json({ message: "Only Admin or Owner can manage users" });
        }

        const { userId } = req.params;
        const membership = await loadCompanyMembership(userId, companyId);
        if (!membership) return res.status(404).json({ message: "User not found in this company" });

        const isDeveloper = requesterIsDeveloper(currentRole, requestRole);
        const rejection = rejectFactoryUserUpdate(membership.role, isDeveloper, req.body);
        if (rejection) return res.status(rejection.status).json({ message: rejection.message });

        const { normalizedPageAccess, credentialChanged } = planFactoryUserUpdate(req.body);
        const newCredentialVersion = await updateFactoryUser(companyId, userId, req.body, normalizedPageAccess);

        // Global credential rotation invalidates every session for the shared
        // identity. Tenant-only profile/access changes revoke only sessions that
        // are operating inside the affected company.
        if (newCredentialVersion != null) {
          await revokeUserSessions(pool, userId);
        } else {
          await revokeUserCompanySessions(pool, userId, companyId);
        }
        res.json({
          message: credentialChanged || newCredentialVersion != null ? "User updated" : "User access updated",
        });
      } catch (error: unknown) {
        logger.error("Error updating factory user:", { error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
