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
import { pool } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";

export const positiveId = (value: unknown): number | null =>
  typeof value === "string" && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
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
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const client = await pool.connect();
      try {
        await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(companyId)]);
        const suppliers = await client.query(
          `
        SELECT DISTINCT s.id, s.legal_name AS name, s.stock_group_id
        FROM suppliers s JOIN containers c ON c.supplier_id = s.id
        WHERE c.company_id = $1 AND s.deleted_at IS NULL
        ORDER BY name, s.id
      `,
          [companyId]
        );
        const groups = await client.query(
          `
        SELECT id, name FROM stock_groups
        WHERE company_id = $1 AND deleted_at IS NULL ORDER BY name, id
      `,
          [companyId]
        );
        await client.query("ROLLBACK");
        return res.json({ suppliers: suppliers.rows, groups: groups.rows });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        logger.error("Supplier profit options failed", { error });
        return res.status(500).json({ message: getErrorMessage(error) });
      } finally {
        client.release();
      }
    }
  );
}
