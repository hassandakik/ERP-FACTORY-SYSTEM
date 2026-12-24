// Extracted from ./factorySheetsAndSacksRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { pool } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { getFactoryCompanyId, hasWriteAccess } from "./factorySheetsAndSacksRoutesHelpers";
import { deleteItemInput } from "./factorySheetsAndSacksRoutesSchemas";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerSheetsAndSacksDeleteRoute(app: Express) {
  // ── DELETE /api/factory/sheets-sacks/:id ─────────────────────────────────
  app.delete(
    "/api/factory/sheets-sacks/:id",
    requireAuth,
    validateRequest(deleteItemInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        const id = parseInt(req.params.id);
        if (!companyId) return sendNoCompanySelected(res);
        if (!(await hasWriteAccess(req, companyId))) return res.status(403).json({ message: "Access denied" });

        const { rowCount } = await pool.query(`DELETE FROM factory_sheets_sacks WHERE id = $1 AND company_id = $2`, [
          id,
          companyId,
        ]);
        if (!rowCount) return res.status(404).json({ message: "Item not found" });
        res.json({ success: true });
      } catch (err: unknown) {
        logger.error("DELETE /api/factory/sheets-sacks/:id error:", { error: err });
        res.status(500).json({ message: getErrorMessage(err) || "Failed to delete" });
      }
    }
  );
}
