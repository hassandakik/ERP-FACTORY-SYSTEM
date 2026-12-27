/**
 * containerLoadedItemsRoutes: ContainerLoadedItemReport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response, RequestHandler } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { eq, and, sql } from "drizzle-orm";
import { db } from "../../db";
import { parseId, parseOptionalId } from "../../lib/parseId";
import { buildAliasMap } from "../../services/helpers/proformaBarcodeHelpers";
import { supplierProformaLines, supplierProformas } from "@shared/schema";
import { readVerificationLoadedItems } from "../../services/containers/containerItemsSource";

import { verifyContainerOwnership } from "../../services/container-loaded-items/_helpers";
import { readVerificationDestinationCodes } from "../../services/container-loaded-items/readVerificationDestinationCodes";
import { compareProformaToLoaded } from "./verificationComparison";
import { registerContainerVerificationExportRoutes } from "./registerContainerVerificationExportRoutes";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerContainerLoadedItemReportRoutes(app: Express, requireAuth: RequestHandler) {
  registerContainerVerificationSummaryRoutes(app, requireAuth);
  registerContainerVerificationExportRoutes(app, requireAuth);
}

function registerContainerVerificationSummaryRoutes(app: Express, requireAuth: RequestHandler) {
  app.get(
    "/api/suppliers/:supplierId/containers/:containerId/verification-summary",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const supplierId = parseId(req.params.supplierId);
        if (supplierId === null) return res.status(400).json({ message: "Invalid id" });
        const containerId = parseId(req.params.containerId);
        if (containerId === null) return res.status(400).json({ message: "Invalid id" });
        const proformaId = parseOptionalId(req.query.proformaId);
        if (!proformaId) return res.status(400).json({ message: "proformaId query param required" });

        if (!(await verifyContainerOwnership(containerId, companyId)))
          return res.status(403).json({ message: "Access denied" });

        const [proforma] = await db
          .select()
          .from(supplierProformas)
          .where(
            and(
              eq(supplierProformas.id, proformaId),
              sql`(${supplierProformas.companyId} = ${companyId} OR (${supplierProformas.destinationCompanyId} = ${companyId} AND EXISTS (SELECT 1 FROM companies child WHERE child.id = ${companyId} AND child.parent_company_id = ${supplierProformas.companyId})))`
            )
          );
        if (!proforma) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));

        const proformaLines = await db
          .select()
          .from(supplierProformaLines)
          .where(eq(supplierProformaLines.proformaId, proformaId));

        // Read straight from the container's purchase orders (what the container page shows).
        const loadedItems = await readVerificationLoadedItems(containerId, companyId);

        const { map: aliasMap, conflicts: allAliasConflicts, names: stockItemNames } = await buildAliasMap(companyId);

        // Only surface conflicts relevant to barcodes actually present in this
        // proforma/container pair, so unrelated stale conflicts elsewhere in
        // the company don't spam every verification screen.
        const relevantRawCodes = new Set([
          ...proformaLines.map((l) => (l.barcode || "").trim().toLowerCase()),
          ...loadedItems.map((i) => (i.barcode || "").trim().toLowerCase()),
        ]);
        const aliasConflicts = allAliasConflicts.filter((c) => relevantRawCodes.has(c.aliasCode.trim().toLowerCase()));

        const destinationCodes = await readVerificationDestinationCodes(
          containerId,
          companyId,
          proforma.destinationCompanyId,
          loadedItems
        );
        const comparison = compareProformaToLoaded({
          proformaLines,
          loadedItems,
          aliasMap,
          stockItemNames,
          destinationCodes,
        });

        res.json({
          proforma: { id: proforma.id, reference: proforma.reference },
          containerId,
          supplierId,
          comparison,
          proformaLines,
          loadedItems,
          aliasConflicts,
        });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
