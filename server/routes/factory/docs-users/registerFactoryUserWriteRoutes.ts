// Extracted from ./registerFactoryUsersAccessRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth, requirePasswordConfirmation } from "../../../auth";
import { privilegedMutationRateLimit } from "../../../middleware/privilegedEndpointSecurity";
import { validateRequest } from "../../../lib/validateRequest";
import * as schema from "./factoryUsersWriteSchemas";
import { normalizeAssignableFactoryPageKeys } from "@shared/factoryPermissionCatalog";
import {
  canManageFactoryUsers,
  loadCompanyMembership,
  requesterIsDeveloper,
} from "../../../services/factory/docs-users/usersAccessRoutesLoadCompanyMembership";
import {
  createdFactoryUserBody,
  createFactoryUser,
  newFactoryUserRejection,
  planFactoryUserUpdate,
  rejectFactoryUserUpdate,
  revokeFactoryUserSessions,
  updateFactoryUser,
} from "./factoryUserWriteTransactions";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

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
        if (!companyId) return sendNoCompanySelected(res);
        if (!canManageFactoryUsers(currentRole, requestRole)) {
          return res.status(403).json({ message: "Only Admin or Owner can manage users" });
        }

        const { username, password, pageAccess } = req.body;
        const rejection = await newFactoryUserRejection(username, password);
        if (rejection) {
          return res.status(400).json({ message: rejection });
        }

        const normalizedPageAccess = normalizeAssignableFactoryPageKeys(pageAccess);

        const newUser = await createFactoryUser(companyId, req.body, normalizedPageAccess);

        res.status(201).json(createdFactoryUserBody(newUser, req.body, normalizedPageAccess));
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
        if (!companyId) return sendNoCompanySelected(res);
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

        await revokeFactoryUserSessions(userId, companyId, newCredentialVersion);
        res.json({
          message: credentialChanged || newCredentialVersion != null ? "User updated" : "User access updated",
        });
      } catch (error: unknown) {
        logger.error("Error updating factory user:", { error });
        sendHttpError(res, error);
      }
    }
  );
}
