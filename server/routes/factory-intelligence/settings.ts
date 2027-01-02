/**
 * factoryIntelligenceRoutes: FactorySettings endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import type { AppDb, AuthMiddleware } from "../shared/routeBoundaryTypes";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { cache } from "../../lib/simpleCache";
import { COMPANY_SETTINGS_CACHE_MS, factorySettingsCacheKey } from "../../lib/companySettingsCache";
import { clearCompanySettingsCacheEverywhere } from "../../services/accounting/invalidateCompanyFxRateCaches";
import { eq, sql } from "drizzle-orm";
import { factorySettings } from "@shared/schema";
import { INTELLIGENCE_FLAGS } from "@shared/factoryIntelligence/features";
import { loadIntelligenceFlags } from "../../services/factory-intelligence/settingsStore";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { registerFactoryPriorityRoutes } from "./registerFactoryPriorityRoutes";
import { INITIAL_FACTORY_FEATURES } from "../../services/factory-intelligence/factoryPriorityInput";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
export { INITIAL_FACTORY_FEATURES } from "../../services/factory-intelligence/factoryPriorityInput";

const UNSAFE_SETTINGS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

// A genuinely dynamic key map: the settings page sends its whole settings object
// (client/src/pages/factory/factorysettings/useFactorySettingsPersistence.ts), and
// every key that is not a known column is stored in extraSettings.
const updateFactorySettingsInput = {
  query: emptyQuery,
  body: z.record(z.string(), z.unknown()),
} satisfies RequestSchemas;

const featureFlags = [
  "dashboardEnabled",
  "kpisEnabled",
  "profitabilityEnabled",
  "alertsEnabled",
  "supplierScoringEnabled",
  "mixOptimizerEnabled",
  "traceabilityEnabled",
  "balePhotosEnabled",
  "wasteTrackingEnabled",
  "cashflowEnabled",
  "rolesEnabled",
  "netProfitEnabled",
  "productionSummaryEnabled",
  "supplierReportEnabled",
  "supplierStatementEnabled",
  "hideSellingPrice",
  "hideAvgCost",
] as const;
const KNOWN_SETTINGS_COLUMNS = new Set(["companyId", "laborCostPerKg", "overheadPerKg", ...featureFlags]);

/** Every other setting goes to the extraSettings JSONB. The intelligence switches have their own audited save. */
const isExtraSetting = (key: string) =>
  !KNOWN_SETTINGS_COLUMNS.has(key) &&
  !["id", "updatedAt", "extraSettings"].includes(key) &&
  !INTELLIGENCE_FLAGS.has(key);

export function registerFactorySettingsRoutes(app: Express, requireAuth: AuthMiddleware, db: AppDb) {
  // ───────────────────────────────────────────────
  // 1. Settings CRUD
  // ───────────────────────────────────────────────

  app.get("/api/factory/settings", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const result = await cache(factorySettingsCacheKey(companyId), COMPANY_SETTINGS_CACHE_MS, async () => {
        let [settings] = await db.select().from(factorySettings).where(eq(factorySettings.companyId, companyId));

        if (!settings) {
          // Another request may create the settings row at the same time.
          // Do not overwrite the operational flag if that happens.
          const [created] = await db
            .insert(factorySettings)
            .values({
              companyId,
              ...INITIAL_FACTORY_FEATURES,
            })
            .onConflictDoNothing()
            .returning();
          settings =
            created ?? (await db.select().from(factorySettings).where(eq(factorySettings.companyId, companyId)))[0];
        }

        // Spread extraSettings so clients see all flags as top-level fields
        const extra = settings.extraSettings ?? {};
        return { ...settings, ...extra };
      });

      // Never cached here, so a switch change is live on the next read.
      res.json({ ...result, ...(await loadIntelligenceFlags(companyId)) });
    } catch (error: unknown) {
      logger.error("Error fetching factory settings:", { error: error });
      sendHttpError(res, error);
    }
  });

  registerFactoryPriorityRoutes(app, requireAuth, db);

  app.put(
    "/api/factory/settings",
    requireAuth,
    validateRequest(updateFactorySettingsInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        const denied = rejectProtectedSettings(req, res);
        if (denied) return denied;
        if (!companyId) return sendNoCompanySelected(res);

        const { laborCostPerKg, overheadPerKg } = req.body;
        const updateData: Partial<typeof factorySettings.$inferInsert> & { updatedAt: Date } = {
          updatedAt: new Date(),
        };
        for (const key of featureFlags) {
          const value = req.body[key];
          if (value !== undefined) updateData[key] = value;
        }
        if (laborCostPerKg !== undefined) updateData.laborCostPerKg = String(laborCostPerKg);
        if (overheadPerKg !== undefined) updateData.overheadPerKg = String(overheadPerKg);

        // Collect any extra boolean/string settings into extraSettings JSONB
        const extraKeys = Object.keys(req.body).filter(isExtraSetting);
        if (extraKeys.length > 0) {
          // Build the patch from own entries (never bracket writes keyed by user
          // input) and drop prototype-shaped keys entirely.
          const allowedExtraKeys = new Set(extraKeys);
          updateData.extraSettings = Object.fromEntries(
            Object.entries(req.body as Record<string, unknown>).filter(
              ([key, value]) => allowedExtraKeys.has(key) && value !== undefined && !UNSAFE_SETTINGS_KEYS.has(key)
            )
          );
        }

        const [result] = await db
          .insert(factorySettings)
          .values({ companyId, ...updateData })
          .onConflictDoUpdate({
            target: factorySettings.companyId,
            set:
              extraKeys.length > 0
                ? {
                    ...updateData,
                    // Merge only supplied keys against the CURRENT DB row, not a
                    // stale prefetched copy. Keep the protected flag untouched.
                    extraSettings: sql`COALESCE(${factorySettings.extraSettings}, '{}'::jsonb) || ${JSON.stringify(updateData.extraSettings)}::jsonb`,
                  }
                : updateData,
          })
          .returning();

        const resultExtra = result.extraSettings ?? {};
        clearCompanySettingsCacheEverywhere(companyId);
        res.json({ ...result, ...resultExtra, ...(await loadIntelligenceFlags(companyId)) });
      } catch (error: unknown) {
        logger.error("Error updating factory settings:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
function rejectProtectedSettings(req: Request, res: Response) {
  const prefix = req.body?.baleArticlePrefix;
  if (prefix !== undefined && prefix !== "HMD" && prefix !== "H&M") {
    return res.status(400).json({ message: "Choose HMD or H&M for bale article codes." });
  }
  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, "automaticPriorityPrintingEnabled")) {
    return res.status(403).json({ message: "Use the protected Automatic Priority Mode endpoint." });
  }
  const stickerKeys = ["doubleStickerExcludedIds", "doubleStickerProductIds", "doubleStickerColorSlugs"];
  if (stickerKeys.some((key) => Object.prototype.hasOwnProperty.call(req.body ?? {}, key))) {
    return res.status(403).json({ message: "Use the Double Sticker Printing item selection." });
  }
  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, "monthlyProductionRowOrder")) {
    return res.status(403).json({ message: "Use the Monthly Production Matrix order endpoint." });
  }
  return null;
}
