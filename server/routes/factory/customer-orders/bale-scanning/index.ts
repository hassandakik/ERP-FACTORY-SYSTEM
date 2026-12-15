/**
 * baleScanningRoutes route composition.
 *
 * Registration order matches the original single-file module exactly.
 * Express resolves first-match, so reordering these calls can change which
 * handler serves a request - config/route-manifest.json pins the result.
 */
import type { Express } from "express";
import { registerOrderBaleScanRoutes } from "./scan";
import { registerIgnoreProformaApprovalRoutes } from "./ignoreProformaApprovalRoutes";
import { registerOrderBaleBulkImportRoutes } from "./bulk-import";
import { registerOrderBaleRemovalRoutes } from "./remove";
import { registerFinalizedLoadingReturnRoutes } from "./finalized-returns";
import { registerOrderBaleSwapRoutes } from "./swap";
import { registerOrderBaleExchangeRoutes } from "./exchange";

export function registerBaleScanningRoutes(app: Express) {
  registerIgnoreProformaApprovalRoutes(app);
  registerOrderBaleScanRoutes(app);
  registerOrderBaleBulkImportRoutes(app);
  registerOrderBaleRemovalRoutes(app);
  registerFinalizedLoadingReturnRoutes(app);
  registerOrderBaleSwapRoutes(app);
  registerOrderBaleExchangeRoutes(app);
}
