// Extracted from ./factorySheetsAndSacksRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { pool } from "../../../db";
import { requireAuth } from "../../../auth";
import { getFactoryCompanyId } from "./factorySheetsAndSacksRoutesHelpers";

const LOG_COLS = `
  id, company_id AS "companyId", item_id AS "itemId",
  item_name AS "itemName", item_type AS "itemType",
  action, pieces, packs,
  unit_price AS "unitPrice", total_value AS "totalValue",
  notes, created_at AS "createdAt"
`;

export function registerSheetsAndSacksLogRoute(app: Express) {
  // ── GET /api/factory/sheets-sacks/log ─────────────────────────────────────
  // Must be before /:id routes
  app.get("/api/factory/sheets-sacks/log", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const { from, to, action, itemId, limit } = req.query;
      const params: unknown[] = [companyId];
      const conditions: string[] = ["company_id = $1"];

      if (from) {
        params.push(from);
        conditions.push(`created_at >= $${params.length}::date`);
      }
      if (to) {
        params.push(to);
        conditions.push(`created_at < ($${params.length}::date + interval '1 day')`);
      }
      if (action && action !== "all") {
        params.push(action);
        conditions.push(`action = $${params.length}`);
      }
      const parsedItemId = itemId ? parseInt(itemId as string) : NaN;
      if (!isNaN(parsedItemId)) {
        params.push(parsedItemId);
        conditions.push(`item_id = $${params.length}`);
      }

      const maxRows = Math.min(parseInt((limit as string) || "500") || 500, 2000);
      params.push(maxRows);

      const { rows } = await pool.query(
        `SELECT ${LOG_COLS}
         FROM factory_sheets_sacks_log
         WHERE ${conditions.join(" AND ")}
         ORDER BY created_at DESC
         LIMIT $${params.length}`,
        params
      );
      res.json(rows);
    } catch (err: unknown) {
      logger.error("GET /api/factory/sheets-sacks/log error:", { error: err });
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });
}
