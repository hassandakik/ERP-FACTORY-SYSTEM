/**
 * adminRepairRoutes: AdminInventoryValueRepair endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { resultRows } from "../../../lib/queryResult";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import {
  assertNoInventoryCutoverTx,
  sendInventoryCutoverRefusal,
} from "../../../services/accounting/perpetualInventory/cutoverRefusal";
import {
  repairCorruptedInventory,
  repairedValuation,
  type CorruptedInventoryRow,
} from "../../../services/inventory/admin-stock-repair/repairCorruptedInventory";
import { stockRepairFailures } from "../../../services/inventory/admin-stock-repair/stockRepairFailure";
import { sql } from "drizzle-orm";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

const repairInventoryValuesInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

/** Each corrupted row with the rate and value the repair would write, and why. */
function previewInventoryRepair(corruptedRows: CorruptedInventoryRow[]) {
  const previewRows = [];
  for (const row of corruptedRows) {
    const { qty, oldRate, oldValue, newRate, newValue } = repairedValuation(row);
    const reasons: string[] = [];

    if (qty <= 0 && oldValue > 0.01) reasons.push("qty <= 0 but value > 0");
    if (oldRate < 0) reasons.push("negative average_rate");
    if (qty > 0 && oldValue < -0.01) reasons.push("qty > 0 but total_value < 0");
    if (qty <= 0 && Math.abs(oldRate) > 0.001) reasons.push("qty <= 0 but rate != 0");

    previewRows.push({
      id: row.id,
      locationId: row.location_id,
      locationName: row.location_name || "Unknown",
      stockItemId: row.stock_item_id,
      stockItemName: row.stock_item_name || "Unknown",
      quantity: qty,
      oldRate,
      oldValue,
      newRate,
      newValue,
      reason: reasons.join("; "),
    });
  }
  return previewRows;
}

export function registerAdminInventoryValueRepairRoutes(app: Express) {
  app.get("/api/admin/repair-inventory-values/preview", requireAuth, requireRole("Admin"), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      const detectResult = await db.execute(
        sql`SELECT i.id, i.location_id, i.stock_item_id, i.quantity, i.average_rate, i.total_value,
                   l.name AS location_name,
                   si.name AS stock_item_name
            FROM inventory i
            LEFT JOIN locations l ON l.id = i.location_id
            LEFT JOIN stock_items si ON si.id = i.stock_item_id
            WHERE i.company_id = ${companyId}
            AND (
              (CAST(i.quantity AS DECIMAL) <= 0 AND CAST(i.total_value AS DECIMAL) > 0.01)
              OR CAST(i.average_rate AS DECIMAL) < 0
              OR (CAST(i.quantity AS DECIMAL) > 0 AND CAST(i.total_value AS DECIMAL) < -0.01)
              OR (CAST(i.quantity AS DECIMAL) <= 0 AND ABS(CAST(i.average_rate AS DECIMAL)) > 0.001)
            )`
      );

      const corruptedRows = resultRows<CorruptedInventoryRow>(detectResult);

      if (!corruptedRows || corruptedRows.length === 0) {
        return res.json({ rows: [] });
      }

      const previewRows = previewInventoryRepair(corruptedRows);

      res.json({ rows: previewRows });
    } catch (error: unknown) {
      logger.error("Inventory repair preview error:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.post(
    "/api/admin/repair-inventory-values",
    requireAuth,
    requireRole("Admin"),
    validateRequest(repairInventoryValuesInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }
        // Wave 11: refused after the company's perpetual-inventory cut-over.
        await assertNoInventoryCutoverTx(db, companyId, "repair-inventory-values");

        const { rows: correctedRows, failed } = await repairCorruptedInventory(companyId);
        if (correctedRows.length === 0 && failed.length === 0) {
          return res.json({ message: "No corrupted inventory rows found", corrected: 0, rows: [] });
        }

        res.json({
          message: `Repaired ${correctedRows.length} corrupted inventory rows`,
          corrected: correctedRows.length,
          rows: correctedRows,
          ...stockRepairFailures(failed),
        });
      } catch (error: unknown) {
        if (sendInventoryCutoverRefusal(res, error)) return;
        logger.error("Inventory repair error:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  // ============================================================
  // NET PROFIT EXCEL EXPORT
  // ============================================================
}
