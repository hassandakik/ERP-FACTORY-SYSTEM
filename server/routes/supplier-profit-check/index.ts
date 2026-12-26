/**
 * supplierProfitCheckRoutes route composition.
 *
 * Registration order matches the original single-file module exactly.
 * Express resolves first-match, so reordering these calls can change which
 * handler serves a request - config/route-manifest.json pins the result.
 */
import type { Express, RequestHandler } from "express";
import { requireNonPOS } from "../../auth";
import { registerSupplierProfitLookupRoutes } from "./lookups";
import { registerSupplierProfitAnalyzeRoutes } from "./analyze";
import { registerSupplierProfitProformaRoutes } from "./proforma";
import { registerSupplierProfitExportRoutes } from "./export";
import { registerSupplierProfitPoOverrideRoutes } from "./po-overrides";
import { registerSupplierProfitImportRoutes } from "./import-by-codes";
import { registerSupplierProfitAddStockItemRoutes } from "./add-stock-item";

export function registerSupplierProfitCheckRoutes(app: Express, requireAuth: RequestHandler) {
  // Shop till users have no business with supplier prices and margins.
  const officeOnly = [requireAuth, requireNonPOS];
  registerSupplierProfitLookupRoutes(app, officeOnly);
  registerSupplierProfitAnalyzeRoutes(app, requireAuth);
  registerSupplierProfitProformaRoutes(app, requireAuth);
  registerSupplierProfitExportRoutes(app, officeOnly);
  registerSupplierProfitPoOverrideRoutes(app, officeOnly);
  registerSupplierProfitImportRoutes(app, officeOnly);
  registerSupplierProfitAddStockItemRoutes(app, requireAuth);
}
