// Extracted from ./documents.ts
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { sql } from "drizzle-orm";
import { getCompanyId } from "./_helpers";
import { validateRequest } from "../../../lib/validateRequest";
import * as schemas from "./shippingContainerRouteSchemas";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerShippingContainerGhostDocumentCleanupRoute(app: Express) {
  // ── POST cleanup ghost document records ──────────────────────────────────────
  // Admin/dev utility: removes rows with no real file content.
  app.post(
    "/api/factory/shipping-container-docs/cleanup-ghosts",
    requireAuth,
    validateRequest(schemas.cleanupGhostDocsInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const result = await db.execute(sql`
        DELETE FROM factory_shipping_container_documents
        WHERE company_id = ${companyId}
          AND (file_name IS NULL OR file_name = '' OR file_name = '-')
          AND file_data IS NULL
          AND (file_url IS NULL OR file_url = '' OR file_url = '-')
      `);

        const removed = result.rowCount ?? 0;
        res.json({ success: true, removed });
      } catch (error: unknown) {
        logger.error("Error cleaning up ghost documents:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
