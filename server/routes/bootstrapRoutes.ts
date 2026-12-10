/**
 * GET /api/bootstrap — everything the app shell reads before the first page
 * asks for its own data, in one response instead of a chain of requests:
 *
 *   user              = GET /api/auth/me
 *   companies         = GET /api/user/companies
 *   languagePreference= GET /api/language-preference
 *   userPreferences   = GET /api/user-preferences
 *   christmasMode     = GET /api/seasonal/christmas-mode
 *   companyId         = the session's active company
 *   company           = GET /api/companies/:companyId
 *   companySettings   = GET /api/company-settings
 *   erpPages          = GET /api/my-erp-pages
 *
 * Each part is built by the same function its own endpoint uses, so the
 * shapes cannot drift; every individual endpoint keeps working. The route
 * access manifest binds this route to the session's active company, so the
 * company parts are always that company's (the client seeds its query keys
 * with them, see client/src/lib/appBootstrap.ts).
 */
import type { Express } from "express";

import { requireAuth } from "../auth";
import { getErrorMessage } from "../lib/httpHandlers";
import { storage } from "../storage";
import { loadMyErpPages } from "./admin/registerUserManagementRoutes";
import { authenticatedUserPayload } from "./auth/coreAuthSessionRoutes";
import { loadLanguagePreference } from "./auth/languagePreferenceRoutes";
import { disableSessionResponseCaching } from "./auth/prepareCompanyPayload";
import { loadUserCompanyAssignments } from "./auth/registerCompanyCrudRoutes";
import { loadUserPreferences } from "./auth/registerUserLocationPreferenceRoutes";
import { loadCompanySettings } from "./registerBaleReprintAndSettingsRoutes";
import { loadChristmasModeForUser } from "./seasonalAppearanceRoutes";
import { apiError } from "@shared/i18n/serverMessages";

export function registerBootstrapRoutes(app: Express): void {
  app.get("/api/bootstrap", requireAuth, async (req, res) => {
    disableSessionResponseCaching(res);
    try {
      const user = await authenticatedUserPayload(req);
      if (!req.user || !user) return res.status(401).json(apiError("AUTH_REQUIRED"));
      const companyId = Number(req.session.currentCompanyId) || null;
      const role = req.session.currentRole;
      if (!companyId || !role) return res.status(400).json({ message: "No company or role selected" });

      // One after another: a request may hold a single pinned database
      // connection, which must not run statements concurrently.
      const userId = req.user.id;
      const companies = await loadUserCompanyAssignments(req.user);
      const languagePreference = await loadLanguagePreference(userId);
      const userPreferences = await loadUserPreferences(userId);
      const christmasMode = await loadChristmasModeForUser(userId);
      const company = (await storage.getCompanyById(companyId)) ?? null;
      const companySettings = await loadCompanySettings(companyId);
      const erpPages = await loadMyErpPages(companyId, role, userId);
      res.json({
        user,
        companies,
        languagePreference,
        userPreferences,
        christmasMode,
        companyId,
        company,
        companySettings,
        erpPages,
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
