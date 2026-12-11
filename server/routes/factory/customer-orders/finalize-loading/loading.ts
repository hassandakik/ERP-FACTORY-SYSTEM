/**
 * orderFinalizeLoadingRoutes: OrderLoading endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { registerOrderLoadingCreateRoute } from "./registerOrderLoadingCreateRoute";
import { registerOrderFinalizeLoadingRoute } from "./registerOrderFinalizeLoadingRoute";

export function registerOrderLoadingRoutes(app: Express) {
  registerOrderLoadingCreateRoute(app);
  registerOrderFinalizeLoadingRoute(app);
}
