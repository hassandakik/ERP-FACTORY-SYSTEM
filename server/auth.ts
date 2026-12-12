import { Request, Response, NextFunction } from "express";
import { logDenied } from "./authDenialLog";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "./db";
import { userLocations } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { enforceRuntimeSession } from "./services/security/sessionEnforcementAdapter";
import { hydrateActiveCredentialVersion } from "./services/security/credentialVersionService";
import { isOwnerProtectedDeleteRequest, authorizeExplicitCompanyScope } from "./authHelpers";
import { apiError } from "@shared/i18n/serverMessages";
export { canDelete, canModifyDate } from "./authHelpers";

function rejectInvalidSession(
  req: Request,
  res: Response,
  result: ReturnType<typeof enforceRuntimeSession>,
  fallbackMessage: string
) {
  logDenied({
    userId: req.session.userId ?? null,
    username: req.session.username ?? null,
    role: req.session.currentRole ?? null,
    companyId: req.session.currentCompanyId ?? null,
    method: req.method,
    path: req.path,
    reason: result.code,
  });

  if (result.destroySession) {
    req.session.destroy(() => undefined);
  }

  return res.status(result.status).json({ message: fallbackMessage });
}

async function enforceCredentialAwareSession(
  req: Request,
  options: { requireCompanyContext: boolean; requireRecentPasswordConfirmation?: boolean }
) {
  if (req.session.userId) {
    await hydrateActiveCredentialVersion(
      db,
      req.session as unknown as Parameters<typeof hydrateActiveCredentialVersion>[1]
    );
  }
  return enforceRuntimeSession(req.session as unknown as Parameters<typeof enforceRuntimeSession>[0], options);
}

export async function requireLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await enforceCredentialAwareSession(req, {
      requireCompanyContext: false,
    });
    if (!result.valid) {
      return rejectInvalidSession(req, res, result, "Unauthorized");
    }
    next();
  } catch (error) {
    next(error);
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const sessionResult = await enforceCredentialAwareSession(req, {
      requireCompanyContext: true,
    });
    if (!sessionResult.valid) {
      const message = sessionResult.code === "SESSION_COMPANY_REQUIRED" ? "No company selected" : "Unauthorized";
      return rejectInvalidSession(req, res, sessionResult, message);
    }

    const role = req.session.currentRole;
    if (!role) {
      return res.status(401).json(apiError("AUTH_REQUIRED"));
    }

    // Owners may delete normal operational records (including bales), but
    // voucher and account deletion remains protected centrally.
    if (hasRolePermission(role, "company.owner") && isOwnerProtectedDeleteRequest(req.method, req.path)) {
      logDenied({
        userId: req.session.userId ?? null,
        username: req.session.username ?? null,
        role,
        companyId: req.session.currentCompanyId ?? null,
        method: req.method,
        path: req.path,
        reason: "Owner role cannot delete vouchers or accounts",
      });
      return res.status(403).json({ message: "Owners cannot delete vouchers or accounts" });
    }

    if (!authorizeExplicitCompanyScope(req, res)) return;

    req.user = {
      id: req.session.userId,
      username: req.session.username,
      role,
      assignedLocationId: req.session.currentLocationId ?? null,
      posStation: req.session.currentPOSStation ?? null,
      cashAccountId: req.session.cashAccountId ?? null,
      canSellNegativeStock: ["Admin", "Owner", "Manager", "Developer"].includes(role)
        ? true
        : (req.session.canSellNegativeStock ?? false),
      posViewOnly: req.session.posViewOnly ?? false,
      daybookEditDays: req.session.daybookEditDays ?? 0,
      canAccessCustomers: req.session.canAccessCustomers ?? false,
      canDeleteRecords: req.session.canDeleteRecords ?? false,
    } as unknown as {
      id: string | undefined;
      username: string | undefined;
      role: string;
      assignedLocationId: number | null;
      posStation: number | null;
      cashAccountId: number | null;
      canSellNegativeStock: boolean;
      posViewOnly: boolean;
      daybookEditDays: number;
      canAccessCustomers: boolean;
      canDeleteRecords: boolean;
    } & (
      | ({
          id: string;
          active: boolean;
          createdAt: Date;
          username: string;
          password: string;
          chatbotEnabled: boolean;
          hiddenErpCostFields: string[];
        } & {
          role?: string;
          assignedLocationId?: number | null;
          posStation?: number | null;
          cashAccountId?: number | null;
          canSellNegativeStock?: boolean;
          daybookEditDays?: number;
          canAccessCustomers?: boolean;
        })
      | undefined
    );

    next();
  } catch (error) {
    next(error);
  }
}

/** Role lists attached to `requireRole` guards so the route access manifest can verify them. */
export const REQUIRED_ROLES_METADATA = "requiredRoles";

export function requireRole(...roles: string[]) {
  // The handler is deliberately an anonymous arrow: its name is part of the
  // route snapshot (config/route-manifest.json), which must not change. The
  // role list is attached so config/route-access-manifest.json can declare it
  // and tests/route-access-manifest.test.ts can verify the declaration.
  return Object.assign(
    async (req: Request, res: Response, next: NextFunction) => {
      if (!req.user || !req.user.role) {
        return res.status(401).json(apiError("AUTH_REQUIRED"));
      }

      // ERP Tester can exercise Manager-level operational routes, but never Admin/Owner/Developer routes.
      // Settings and administrative APIs are independently blocked by blockErpTesterSettings.
      if (
        hasRolePermission(req.user.role, "system.developer") ||
        roles.includes(req.user.role) ||
        (hasRolePermission(req.user.role, "restricted.erp_tester") && roles.includes("Manager"))
      ) {
        return next();
      }

      return res.status(403).json(apiError("ROLE_FORBIDDEN"));
    },
    { [REQUIRED_ROLES_METADATA]: Object.freeze([...roles]) as readonly string[] }
  );
}

export async function checkPOSLocation(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user?.role) {
      return res.status(401).json(apiError("AUTH_REQUIRED"));
    }

    if (!hasRolePermission(req.user.role, "pos.terminal")) {
      return next();
    }

    const rawLocationId = req.params.locationId ?? req.body?.locationId ?? req.query.locationId;
    const locationId = Number.parseInt(String(rawLocationId ?? ""), 10);

    if (!Number.isInteger(locationId) || locationId <= 0) {
      return next();
    }

    const companyId = req.session.currentCompanyId;
    if (!companyId) {
      return res.status(403).json({ message: "No company selected" });
    }

    const [assignment] = await db
      .select({ id: userLocations.id })
      .from(userLocations)
      .where(
        and(
          eq(userLocations.userId, req.user.id),
          eq(userLocations.companyId, companyId),
          eq(userLocations.locationId, locationId)
        )
      )
      .limit(1);

    if (!assignment) {
      return res.status(403).json({ message: "You can only access data for your assigned locations" });
    }

    return next();
  } catch (error) {
    return next(error);
  }
}

export async function requirePasswordConfirmation(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await enforceCredentialAwareSession(req, {
      requireCompanyContext: true,
      requireRecentPasswordConfirmation: true,
    });
    if (!result.valid) {
      const message =
        result.code === "SESSION_PASSWORD_CONFIRMATION_REQUIRED" ? "Password confirmation required" : "Unauthorized";
      return rejectInvalidSession(req, res, result, message);
    }
    next();
  } catch (error) {
    next(error);
  }
}

export {
  blockErpTesterSettings,
  blockViewOnlyWrites,
  blockUnverifiedCreateOnlyWrites,
  requireNonPOS,
} from "./authWriteGuards";
