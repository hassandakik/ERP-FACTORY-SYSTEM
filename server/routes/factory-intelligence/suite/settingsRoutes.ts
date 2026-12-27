/** Factory Intelligence settings: ten switches, their assumptions and who changed them. */
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { configProblem, intelligenceConfigSchema } from "@shared/factoryIntelligence/config";
import { INTELLIGENCE_FEATURE_KEYS } from "@shared/factoryIntelligence/features";
import { requireRole } from "../../../auth";
import { clearCompanySettingsCacheEverywhere } from "../../../services/accounting/invalidateCompanyFxRateCaches";
import { emptyQuery, validatedInput, validateRequest } from "../../../lib/validateRequest";
import { writeAuditEvent } from "../../../services/audit";
import { forgetReports } from "../../../services/factory-intelligence/reportCache";
import { loadSettingOptions } from "../../../services/factory-intelligence/settingsOptions";
import {
  describeChanges,
  loadIntelligenceState,
  loadSettingHistory,
  saveIntelligenceSettings,
} from "../../../services/factory-intelligence/settingsStore";
import { deny, requireSettingsAccess, sendFailure } from "./featureGate";

const saveInput = {
  query: emptyQuery,
  body: z.strictObject({
    expectedRevision: z.number().int().nonnegative(),
    action: z.enum(["save", "enable_all", "disable_all", "reset"]),
    switches: z.strictObject(
      Object.fromEntries(INTELLIGENCE_FEATURE_KEYS.map((key) => [key, z.boolean()])) as Record<
        (typeof INTELLIGENCE_FEATURE_KEYS)[number],
        z.ZodBoolean
      >
    ),
    config: intelligenceConfigSchema,
  }),
};

export function registerIntelligenceSettingsRoutes(app: Express, requireAuth: RequestHandler) {
  const administrators = requireRole("Admin", "Owner");

  app.get("/api/factory/intelligence-suite/settings", requireAuth, administrators, async (req, res) => {
    try {
      const access = await requireSettingsAccess(req, res);
      if (access) res.json(await loadIntelligenceState(access.companyId));
    } catch (error) {
      sendFailure(res, error);
    }
  });

  app.get("/api/factory/intelligence-suite/settings/history", requireAuth, administrators, async (req, res) => {
    try {
      const access = await requireSettingsAccess(req, res);
      if (access) res.json(await loadSettingHistory(access.companyId));
    } catch (error) {
      sendFailure(res, error);
    }
  });

  app.get("/api/factory/intelligence-suite/settings/options", requireAuth, administrators, async (req, res) => {
    try {
      const access = await requireSettingsAccess(req, res);
      if (access) res.json(await loadSettingOptions(access.companyId, access.actor.userId));
    } catch (error) {
      sendFailure(res, error);
    }
  });

  app.put(
    "/api/factory/intelligence-suite/settings",
    requireAuth,
    administrators,
    validateRequest(saveInput),
    async (req, res) => {
      try {
        const access = await requireSettingsAccess(req, res);
        if (!access) return;
        const { body } = validatedInput(req, saveInput);
        const problem = configProblem(body.config);
        if (problem) return void res.status(400).json({ message: problem });
        const { companyId, actor } = access;
        const before = await loadIntelligenceState(companyId);
        // An Admin cannot let Admins into the owner dashboard; only an owner decides that.
        if (
          !hasRolePermission(access.role, "company.owner_or_developer") &&
          body.config.ownerDashboard.allowAdmins &&
          !before.config.ownerDashboard.allowAdmins
        )
          return void deny(res, 403, "Only an owner can open the Owner Control Dashboard to Admins.", "OWNER_ONLY");
        const saved = await saveIntelligenceSettings({ companyId, actor, ...body });
        if (saved.conflict)
          return void deny(res, 409, "Someone else saved these settings. Reload and try again.", "CONFLICT");
        const changes = describeChanges(before, saved.state);
        if (changes.length > 0)
          await writeAuditEvent({
            userId: actor.userId,
            username: actor.username,
            companyId,
            action: "update",
            tableName: "factory_intelligence_settings",
            recordId: companyId,
            changes: Object.fromEntries(changes.map(({ field, from, to }) => [field, { old: from, new: to }])),
          });
        clearCompanySettingsCacheEverywhere(companyId);
        forgetReports(companyId);
        res.json(saved.state);
      } catch (error) {
        sendFailure(res, error);
      }
    }
  );
}
