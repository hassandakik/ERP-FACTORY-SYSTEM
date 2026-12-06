/**
 * Individual access: per-user Allow / Deny on role permission keys.
 *
 *   GET /api/user-feature-overrides/:userId  → role, eligibility, overrides,
 *       and for every catalog key what the role gives and what applies now.
 *   PUT /api/user-feature-overrides/:userId  → replace the person's overrides.
 *
 * Company Admin / Developer only (route access manifest). Safety rules:
 *   - the company comes from the session; the person must be a member of it;
 *   - nobody can change their own access (403 SELF_ACCESS_CHANGE_FORBIDDEN);
 *   - Admin, Developer and POS members cannot receive overrides (409);
 *   - Settings, user/company management and remote support are never granted,
 *     View Only / Create Only are never granted actions (400);
 *   - the membership row is locked while the overrides are replaced, and one
 *     audit row per change commits in the same transaction.
 */
import type { Express, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireRole } from "../../auth";
import { getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest } from "../../lib/validateRequest";
import { buildPermissionMap, canAccess } from "../../lib/permissionHelpers";
import { logAudit } from "../_helpers";
import { userCompanyRoles } from "@shared/schema";
import {
  applyUserFeatureOverrides,
  parseUserFeatureOverrides,
  userOverrideCatalog,
  userOverrideIneligibleReason,
  userOverrideRefusal,
  userOverrideRefusalMessage,
  USER_OVERRIDE_REASON_MAX_LENGTH,
} from "@shared/userAccessOverrides";
import { getUserFeatureOverrides, replaceUserFeatureOverrides } from "../../services/security/userFeatureOverrideStore";
import * as schema from "./userManagementWriteSchemas";

const INELIGIBLE_MESSAGES = {
  system_role: "Admin and Developer accounts always have full access; individual access does not apply.",
  pos_role: "POS users keep their POS access; individual access does not apply.",
  unknown_role: "This role does not support individual access.",
} as const;

async function companyRoleOf(companyId: number, userId: string): Promise<string | null> {
  const [membership] = await db
    .select({ role: userCompanyRoles.role })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, userId)))
    .limit(1);
  return membership?.role ?? null;
}

async function describeUserAccess(companyId: number, userId: string, role: string) {
  const [roleRows, stored] = await Promise.all([
    storage.getRoleFeaturePermissions(companyId),
    getUserFeatureOverrides(companyId, userId),
  ]);
  const roleMap = buildPermissionMap(roleRows, role);
  const effectiveMap = applyUserFeatureOverrides(roleMap, role, stored);
  const ineligibleReason = userOverrideIneligibleReason(role);
  const keys = userOverrideCatalog(role).map((entry) => entry.key);
  return {
    userId,
    companyId,
    role,
    eligible: ineligibleReason === null,
    ineligibleReason,
    ineligibleMessage: ineligibleReason ? INELIGIBLE_MESSAGES[ineligibleReason] : null,
    overrides: stored.map((row) => ({
      featureKey: row.featureKey,
      enabled: row.enabled,
      reason: row.reason,
      updatedBy: row.updatedBy,
      updatedAt: row.updatedAt,
      applied: ineligibleReason === null && userOverrideRefusal(role, row.featureKey, row.enabled) === null,
    })),
    roleAllowed: Object.fromEntries(keys.map((key) => [key, canAccess(role, key, roleMap)])),
    effectiveAllowed: Object.fromEntries(keys.map((key) => [key, canAccess(role, key, effectiveMap)])),
  };
}

function sessionCompanyId(req: Request, res: Response): number | null {
  const companyId = req.session.currentCompanyId;
  if (!companyId) {
    res.status(400).json({ message: "No company selected" });
    return null;
  }
  return companyId;
}

export function registerUserFeatureOverrideRoutes(app: Express) {
  app.get("/api/user-feature-overrides/:userId", requireAuth, requireRole("Admin"), async (req, res) => {
    try {
      const companyId = sessionCompanyId(req, res);
      if (companyId === null) return;
      const role = await companyRoleOf(companyId, req.params.userId);
      if (!role) return res.status(404).json({ message: "User is not assigned to this company" });
      const self = req.params.userId === (req.user?.id ?? req.session.userId);
      res.json({ ...(await describeUserAccess(companyId, req.params.userId, role)), self });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.put(
    "/api/user-feature-overrides/:userId",
    requireAuth,
    requireRole("Admin"),
    validateRequest(schema.updateUserFeatureOverridesInput),
    async (req, res) => {
      try {
        const companyId = sessionCompanyId(req, res);
        if (companyId === null) return;
        const actorId = req.user?.id ?? req.session.userId;
        const targetId = req.params.userId;
        if (!actorId) return res.status(401).json({ message: "Unauthorized" });
        if (targetId === actorId) {
          return res.status(403).json({
            code: "SELF_ACCESS_CHANGE_FORBIDDEN",
            message: "You cannot change your own access. Ask another administrator.",
          });
        }

        const overrides = parseUserFeatureOverrides(req.body?.overrides);
        if (overrides === null) {
          return res.status(400).json({
            code: "USER_OVERRIDE_INVALID",
            message: "overrides must be a unique list of recognized permissions with true or false",
          });
        }
        const reasonText = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
        const reason = reasonText ? reasonText.slice(0, USER_OVERRIDE_REASON_MAX_LENGTH) : null;

        type Outcome =
          | { status: "not_member" }
          | { status: "ineligible"; role: string }
          | { status: "refused"; featureKey: string; message: string; code: string }
          | { status: "saved"; role: string; changes: Awaited<ReturnType<typeof replaceUserFeatureOverrides>> };

        const outcome: Outcome = await db.transaction(async (tx) => {
          const [membership] = await tx
            .select({ role: userCompanyRoles.role })
            .from(userCompanyRoles)
            .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, targetId)))
            .for("update")
            .limit(1);
          if (!membership) return { status: "not_member" };
          const role = membership.role;
          if (userOverrideIneligibleReason(role) !== null) return { status: "ineligible", role };
          for (const override of overrides) {
            const refusal = userOverrideRefusal(role, override.featureKey, override.enabled);
            if (refusal) {
              return {
                status: "refused",
                featureKey: override.featureKey,
                message: userOverrideRefusalMessage(refusal),
                code: `USER_OVERRIDE_${refusal.toUpperCase()}`,
              };
            }
          }

          const changes = await replaceUserFeatureOverrides(tx, {
            companyId,
            userId: targetId,
            overrides,
            actorId,
            reason,
          });
          for (const change of changes) {
            await logAudit(
              {
                userId: actorId,
                username: req.session.username || "unknown",
                companyId,
                action: change.new === null ? "delete" : change.old === null ? "create" : "update",
                tableName: "user_feature_overrides",
                recordId: null,
                recordIdentifier: `user:${targetId} feature:${change.featureKey}`,
                changes: {
                  enabled: { old: change.old, new: change.new },
                  ...(reason ? { reason: { old: null, new: reason } } : {}),
                },
              },
              tx
            );
          }
          return { status: "saved", role, changes };
        });

        switch (outcome.status) {
          case "not_member":
            return res.status(404).json({ message: "User is not assigned to this company" });
          case "ineligible": {
            const reasonCode = userOverrideIneligibleReason(outcome.role) ?? "unknown_role";
            return res.status(409).json({
              code: `USER_OVERRIDE_${reasonCode.toUpperCase()}`,
              message: INELIGIBLE_MESSAGES[reasonCode],
            });
          }
          case "refused":
            return res
              .status(400)
              .json({ code: outcome.code, featureKey: outcome.featureKey, message: outcome.message });
          case "saved":
            return res.json({
              message: outcome.changes.length === 0 ? "No changes" : "Individual access updated",
              changes: outcome.changes,
              ...(await describeUserAccess(companyId, targetId, outcome.role)),
              self: false,
            });
        }
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
