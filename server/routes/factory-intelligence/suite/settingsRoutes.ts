/** Factory Intelligence settings: ten switches, their assumptions and who changed them. */
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { configProblem, intelligenceConfigSchema } from "@shared/factoryIntelligence/config";
import { INTELLIGENCE_API_BASE, INTELLIGENCE_FEATURE_KEYS } from "@shared/factoryIntelligence/features";
import { requireRole } from "../../../auth";
import { cache } from "../../../lib/simpleCache";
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
import { requireSettingsAccess, sendFailure } from "./featureGate";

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
  const path = `${INTELLIGENCE_API_BASE}/settings`;
  const administrators = requireRole("Admin", "Owner");

  app.get(path, requireAuth, administrators, async (req, res) => {
    try {
      const access = await requireSettingsAccess(req, res);
      if (access) res.json(await loadIntelligenceState(access.companyId));
    } catch (error) {
      sendFailure(res, error);
    }
  });

  app.get(`${path}/history`, requireAuth, administrators, async (req, res) => {
    try {
      const access = await requireSettingsAccess(req, res);
      if (access) res.json(await loadSettingHistory(access.companyId));
    } catch (error) {
      sendFailure(res, error);
    }
  });

  app.get(`${path}/options`, requireAuth, administrators, async (req, res) => {
    try {
      const access = await requireSettingsAccess(req, res);
      if (access) res.json(await loadSettingOptions(access.companyId, access.actor.userId));
    } catch (error) {
      sendFailure(res, error);
    }
  });

  app.put(path, requireAuth, administrators, validateRequest(saveInput), async (req, res) => {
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
        return void res.status(403).json({ message: "Only an owner can open the Owner Control Dashboard to Admins." });
      const saved = await saveIntelligenceSettings({ companyId, actor, ...body });
      if (saved.conflict)
        return void res.status(409).json({ message: "Someone else saved these settings. Reload and try again." });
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
      cache.del(`factory_settings:${companyId}`);
      forgetReports(companyId);
      res.json(saved.state);
    } catch (error) {
      sendFailure(res, error);
    }
  });
}
