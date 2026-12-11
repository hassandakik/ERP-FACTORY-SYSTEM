/**
 * employeePosFinancialRoutes: PosSaleWrite endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { registerPosSaleCreateRoute } from "./registerPosSaleCreateRoute";
import { registerPosSaleUpdateRoute } from "./sale-write-helpers";

export function registerPosSaleWriteRoutes(app: Express) {
  registerPosSaleCreateRoute(app);
  registerPosSaleUpdateRoute(app);
}
