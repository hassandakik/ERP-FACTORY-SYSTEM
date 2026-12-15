// Extracted from ./factorySheetsAndSacksRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { parseSheetsSacksLogRequest, readSheetsSacksLog } from "../../../services/factory/sheetsSacksLogQuery";
import { requireAuth } from "../../../auth";
import { getFactoryCompanyId } from "./factorySheetsAndSacksRoutesHelpers";

export function registerSheetsAndSacksLogRoute(app: Express) {
  // ── GET /api/factory/sheets-sacks/log ─────────────────────────────────────
  // Must be before /:id routes
  app.get("/api/factory/sheets-sacks/log", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const request = parseSheetsSacksLogRequest(companyId, req.query);
      if (!request) return res.status(400).json({ message: "Invalid movement log column filters" });
      const result = await readSheetsSacksLog(request);
      if (request.header.active || request.header.facet) res.set("Cache-Control", "private, no-store");
      res.json(result);
    } catch (err: unknown) {
      logger.error("GET /api/factory/sheets-sacks/log error:", { error: err });
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });
}
