/**
 * factoryDocsUsersRoutes: FactoryDaybookEdit endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { registerDaybookEntryEditRoutes } from "./registerDaybookEntryEditRoutes";
import { registerDaybookCostEditRoute } from "./registerDaybookCostEditRoute";
import { registerDaybookEntryDeleteRoute } from "./registerDaybookEntryDeleteRoute";
import { registerDaybookEntryVoidRoute } from "./registerDaybookEntryVoidRoute";

export function registerFactoryDaybookEditRoutes(app: Express) {
  registerDaybookEntryEditRoutes(app);
  registerDaybookCostEditRoute(app);
  registerDaybookEntryDeleteRoute(app);
  registerDaybookEntryVoidRoute(app);
}
