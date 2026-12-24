import { parseId } from "../../lib/parseId";
import { sendHttpError } from "../../lib/httpHandlers";
import { Express } from "express";
import type { Request, Response, RequestHandler } from "express";
import { db } from "../../db";
import { eq, and, ne, sql } from "drizzle-orm";
import { supplierProformas } from "@shared/schema";
import { registerSupplierProformaEditRoutes } from "./registerSupplierProformaEditRoutes";
import { registerSupplierProformaExportRoutes } from "./registerSupplierProformaExportRoutes";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// Ids stay strings: the handler parses them with parseId and answers its own 400.
const starProformaInput = {
  params: z.strictObject({ supplierId: stringParam, proformaId: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerSupplierProformaRoutes(app: Express, requireAuth: RequestHandler) {
  registerSupplierProformaEditRoutes(app, requireAuth);
  registerSupplierProformaStarRoutes(app, requireAuth);
}

function registerSupplierProformaStarRoutes(app: Express, requireAuth: RequestHandler) {
  registerSupplierProformaExportRoutes(app, requireAuth);

  // ── Star / unstar a proforma ──────────────────────────────────────────────
  // PATCH /api/suppliers/:supplierId/proformas/:proformaId/star
  // Toggles the default proforma per supplier and destination company.
  app.patch(
    "/api/suppliers/:supplierId/proformas/:proformaId/star",
    requireAuth,
    validateRequest(starProformaInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const supplierId = parseId(req.params.supplierId);
        const proformaId = parseId(req.params.proformaId);
        if (supplierId === null || proformaId === null) return res.status(400).json({ message: "Invalid id" });

        const [current] = await db
          .select({
            id: supplierProformas.id,
            isStarred: supplierProformas.isStarred,
            destinationCompanyId: supplierProformas.destinationCompanyId,
            supplierId: supplierProformas.supplierId,
          })
          .from(supplierProformas)
          .where(and(eq(supplierProformas.id, proformaId), eq(supplierProformas.companyId, companyId)));
        if (!current || current.supplierId !== supplierId) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));
        const newStarred = !current.isStarred;

        if (newStarred) {
          // Only unstar defaults within the same destination. Legacy NULL means owner company.
          await db
            .update(supplierProformas)
            .set({ isStarred: false })
            .where(
              and(
                eq(supplierProformas.companyId, companyId),
                eq(supplierProformas.supplierId, supplierId),
                current.destinationCompanyId == null || current.destinationCompanyId === companyId
                  ? sql`(${supplierProformas.destinationCompanyId} IS NULL OR ${supplierProformas.destinationCompanyId} = ${companyId})`
                  : eq(supplierProformas.destinationCompanyId, current.destinationCompanyId),
                ne(supplierProformas.id, proformaId)
              )
            );
        }

        const [updated] = await db
          .update(supplierProformas)
          .set({ isStarred: newStarred })
          .where(eq(supplierProformas.id, proformaId))
          .returning();

        res.json(updated);
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
