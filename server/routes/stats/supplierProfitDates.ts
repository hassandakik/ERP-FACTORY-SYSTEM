/**
 * Read-only ERP supplier profit bridge. Sales use the same recorded sales_items
 * figures and voucher dates as Sales Report. Receipt provenance is NOT proof
 * that a sale of a shared SKU came from one particular supplier.
 *
 * Stock / OTW are CURRENT snapshots, never reconstructed historical balances.
 * No write endpoints, accounting adjustments, or automatic balancing entries.
 */
import type { Express } from "express";
import { requireAuth, requireNonPOS } from "../../auth";
import { supplierProfitOptions } from "../../services/reports/supplierProfitOptions";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export const validDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

export function registerSupplierProfitOptionsRoute(app: Express) {
  app.get(
    "/api/supplier-profit-reconciliation/options",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_analytics"),
    requirePageAccess("page_sales_report"),
    async (req, res) => {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      try {
        return res.json(await supplierProfitOptions(companyId));
      } catch (error) {
        logger.error("Supplier profit options failed", { error });
        return sendHttpError(res, error);
      }
    }
  );
}
