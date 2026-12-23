/** Factory owner-intelligence API. Settings and the literal paths come before the `:feature` ones. */
import type { Express, RequestHandler } from "express";
import { registerIntelligenceMetadataRoutes } from "./metadataRoutes";
import { registerIntelligenceReportRoutes } from "./reportRoutes";
import { registerIntelligenceSettingsRoutes } from "./settingsRoutes";

export function registerIntelligenceSuiteRoutes(app: Express, requireAuth: RequestHandler) {
  registerIntelligenceSettingsRoutes(app, requireAuth);
  registerIntelligenceMetadataRoutes(app, requireAuth);
  registerIntelligenceReportRoutes(app, requireAuth);
}
