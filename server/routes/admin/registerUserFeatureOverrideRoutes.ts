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
import { assignedType } from "../../services/security/customUserTypes";
import { storage } from "../../storage";
import { requireAuth, requireRole } from "../../auth";
import { getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest } from "../../lib/validateRequest";
import { buildPermissionMap, canAccess } from "../../lib/permissionHelpers";
import { logAudit } from "../helpers/_helpers";
import {
  applyUserFeatureOverrides,
  parseUserFeatureOverrides,
  userOverrideCatalog,
  userOverrideIneligibleReason,
  userOverrideRefusal,
  userOverrideRefusalMessage,
  USER_OVERRIDE_REASON_MAX_LENGTH,
  type UserFeatureOverride,
} from "@shared/userAccessOverrides";
import {
  companyMemberRole,
  getUserFeatureOverrides,
  replaceUserFeatureOverrides,
  withLockedCompanyMember,
  type OverrideTransaction,
  type UserFeatureOverrideChange,
} from "../../services/security/userFeatureOverrideStore";
import * as schema from "./userManagementWriteSchemas";
import { sendCustomAccessSimulation } from "./customAccessSimulationResponse";
import { apiError } from "@shared/i18n/serverMessages";

const INELIGIBLE_MESSAGES = {
  system_role: "Admin and Developer accounts always have full access; individual access does not apply.",
  pos_role: "POS users keep their POS access; individual access does not apply.",
  unknown_role: "This role does not support individual access.",
} as const;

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
    customType: stored[0]?.customType,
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

interface SaveInput {
  companyId: number;
  actorId: string;
  actorName: string;
  targetId: string;
  overrides: UserFeatureOverride[];
  reason: string | null;
}

type Outcome =
  | { status: "managed" }
  | { status: "not_member" }
  | { status: "ineligible"; role: string }
  | { status: "refused"; featureKey: string; message: string; code: string }
  | { status: "saved"; role: string; changes: UserFeatureOverrideChange[] };

/** Session company, actor, target and a valid body; answers the request and returns null otherwise. */
function readSaveInput(req: Request, res: Response): SaveInput | null {
  const companyId = sessionCompanyId(req, res);
  if (companyId === null) return null;
  const actorId = req.user?.id ?? req.session.userId;
  const targetId = req.params.userId;
  if (!actorId) {
    res.status(401).json(apiError("AUTH_REQUIRED"));
    return null;
  }
  if (targetId === actorId) {
    res.status(403).json({
      code: "SELF_ACCESS_CHANGE_FORBIDDEN",
      message: "You cannot change your own access. Ask another administrator.",
    });
    return null;
  }
  const overrides = parseUserFeatureOverrides(req.body?.overrides);
  if (overrides === null) {
    res.status(400).json({
      code: "USER_OVERRIDE_INVALID",
      message: "overrides must be a unique list of recognized permissions with true or false",
    });
    return null;
  }
  const reasonText = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  const reason = reasonText ? reasonText.slice(0, USER_OVERRIDE_REASON_MAX_LENGTH) : null;
  return { companyId, actorId, actorName: req.session.username || "unknown", targetId, overrides, reason };
}

/** The first override the role may not receive, as a refusal outcome. */
function firstRefusal(role: string, overrides: readonly UserFeatureOverride[]): Outcome | null {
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
  return null;
}

/** One audit row per change, in the caller's transaction. */
async function auditChanges(tx: OverrideTransaction, input: SaveInput, changes: readonly UserFeatureOverrideChange[]) {
  for (const change of changes) {
    await logAudit(
      {
        userId: input.actorId,
        username: input.actorName,
        companyId: input.companyId,
        action: change.new === null ? "delete" : change.old === null ? "create" : "update",
        tableName: "user_feature_overrides",
        recordId: null,
        recordIdentifier: `user:${input.targetId} feature:${change.featureKey}`,
        changes: {
          enabled: { old: change.old, new: change.new },
          ...(input.reason ? { reason: { old: null, new: input.reason } } : {}),
        },
      },
      tx
    );
  }
}

/** Replace the overrides with the membership row locked; refusals change nothing. */
function saveOverrides(input: SaveInput): Promise<Outcome> {
  return withLockedCompanyMember(input.companyId, input.targetId, async (tx, role): Promise<Outcome> => {
    if (role === null) return { status: "not_member" };
    if (userOverrideIneligibleReason(role) !== null) return { status: "ineligible", role };
    if (await assignedType(tx, input.companyId, input.targetId)) return { status: "managed" };
    const refused = firstRefusal(role, input.overrides);
    if (refused) return refused;
    const changes = await replaceUserFeatureOverrides(tx, {
      companyId: input.companyId,
      userId: input.targetId,
      overrides: input.overrides,
      actorId: input.actorId,
      reason: input.reason,
    });
    await auditChanges(tx, input, changes);
    return { status: "saved", role, changes };
  });
}

async function sendOutcome(res: Response, input: SaveInput, outcome: Outcome) {
  switch (outcome.status) {
    case "managed":
      return res.status(409).json({ message: "Edit this user in Custom user types." });
    case "not_member":
      return res.status(404).json({ message: "User is not assigned to this company" });
    case "ineligible": {
      const reasonCode = userOverrideIneligibleReason(outcome.role) ?? "unknown_role";
      return res
        .status(409)
        .json({ code: `USER_OVERRIDE_${reasonCode.toUpperCase()}`, message: INELIGIBLE_MESSAGES[reasonCode] });
    }
    case "refused":
      return res.status(400).json({ code: outcome.code, featureKey: outcome.featureKey, message: outcome.message });
    case "saved":
      return res.json({
        message: outcome.changes.length === 0 ? "No changes" : "Individual access updated",
        changes: outcome.changes,
        ...(await describeUserAccess(input.companyId, input.targetId, outcome.role)),
        self: false,
      });
  }
}

async function getUserAccess(req: Request, res: Response) {
  try {
    const companyId = sessionCompanyId(req, res);
    if (companyId === null) return;
    if (req.query.view === "customSimulation") return await sendCustomAccessSimulation(req, res, companyId);
    const role = await companyMemberRole(companyId, req.params.userId);
    if (!role) return res.status(404).json({ message: "User is not assigned to this company" });
    const self = req.params.userId === (req.user?.id ?? req.session.userId);
    res.json({ ...(await describeUserAccess(companyId, req.params.userId, role)), self });
  } catch (error: unknown) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

async function putUserAccess(req: Request, res: Response) {
  try {
    const input = readSaveInput(req, res);
    if (input === null) return;
    await sendOutcome(res, input, await saveOverrides(input));
  } catch (error: unknown) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

export function registerUserFeatureOverrideRoutes(app: Express) {
  app.get("/api/user-feature-overrides/:userId", requireAuth, requireRole("Admin"), getUserAccess);
  app.put(
    "/api/user-feature-overrides/:userId",
    requireAuth,
    requireRole("Admin"),
    validateRequest(schema.updateUserFeatureOverridesInput),
    putUserAccess
  );
}
