/**
 * factoryCustomerProformaRoutes: FactoryCustomerProformaLine endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { refusalBody } from "../../../lib/httpError";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import {
  syncProformaReservations,
  isFactoryV2Company,
  computeFreeToPromise,
} from "../../../services/factory/stock-allocation-v2/_stockReservationHelper";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { customerProformas, customerProformaLines, insertCustomerProformaLineSchema } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { createProformaLineInput, deleteProformaLineInput } from "./customerProformaRouteSchemas";
import { registerProformaLineUpdateRoute, proformaInCompany } from "./registerProformaLineUpdateRoute";
import { loadProformaPriceDefaults } from "../../../services/factory/customer-proformas/proformaPriceDefaults";
import { addLineToOpenLoadingPlans } from "../../../services/factory/customer-proformas/openLoadingPlanLines";
import { normalizeFactoryPriceCode, resolveFactoryProformaPricing } from "@shared/factoryPriceFallback";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

const DUPLICATE_LINE = "Article code already exists in this proforma";

export function registerFactoryCustomerProformaLineRoutes(app: Express) {
  app.post(
    "/api/factory/customer-proforma-lines",
    requireAuth,
    validateRequest(createProformaLineInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const parsed = insertCustomerProformaLineSchema.parse(req.body);
        const [proforma] = await db
          .select()
          .from(customerProformas)
          .where(and(eq(customerProformas.id, parsed.proformaId), eq(customerProformas.companyId, companyId)));
        if (!proforma) {
          return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));
        }

        const [existingLine] = await db
          .select()
          .from(customerProformaLines)
          .where(
            and(
              eq(customerProformaLines.proformaId, parsed.proformaId),
              sql`LOWER(TRIM(${customerProformaLines.articleCode})) = ${parsed.articleCode.trim().toLowerCase()}`
            )
          );
        if (existingLine) return res.status(400).json(refusalBody(DUPLICATE_LINE, { article: parsed.articleCode }));

        // factory_v2: warn if requested quantity exceeds free-to-promise (non-blocking)
        let stockWarning: string | undefined;
        if (await isFactoryV2Company(companyId)) {
          const ftp = await computeFreeToPromise(companyId, parsed.articleCode);
          if ((parsed.quantity ?? 0) > ftp) {
            stockWarning = `Insufficient free stock for ${parsed.articleCode}: requested ${parsed.quantity}, available ${ftp}`;
          }
        }

        // New proforma articles must also appear in the expected plan of
        // unfinished linked loadings. The snapshot previously stayed frozen,
        // so verification showed a scanned new article as "Not Requested".
        // Preserve all existing per-loading quantities and finalized history.
        const [line] = await db.transaction(async (tx) => {
          const defaults = await loadProformaPriceDefaults(tx, {
            companyId,
            customerId: proforma.customerId,
            destination: proforma.destination,
          });
          const pricing = resolveFactoryProformaPricing(
            parsed,
            defaults.get(normalizeFactoryPriceCode(parsed.articleCode)) ?? {}
          );
          const [inserted] = await tx
            .insert(customerProformaLines)
            .values({ ...parsed, ...pricing })
            .returning();
          await addLineToOpenLoadingPlans(tx, companyId, inserted);
          return [inserted];
        });
        // Sync — new line changes reservedNotYetLoaded for this proforma
        await syncProformaReservations(db, companyId, parsed.proformaId);

        // Proforma prices are document-specific. The customer agreed-price
        // list changes only through explicit price-list actions.

        res.json({ ...line, ...(stockWarning ? { stockWarning } : {}) });
      } catch (error: unknown) {
        logger.error("Error creating proforma line:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  registerProformaLineUpdateRoute(app);

  app.delete(
    "/api/factory/customer-proforma-lines/:id",
    requireAuth,
    validateRequest(deleteProformaLineInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { id } = validatedInput(req, deleteProformaLineInput).params;

        // Fetch the line first to get its proformaId before deletion
        const [lineToDelete] = await db
          .select()
          .from(customerProformaLines)
          .where(eq(customerProformaLines.id, id))
          .limit(1);
        if (!lineToDelete || !(await proformaInCompany(lineToDelete.proformaId, companyId))) {
          return res.status(404).json({ message: "Proforma line not found" });
        }

        const [deleted] = await db.delete(customerProformaLines).where(eq(customerProformaLines.id, id)).returning();
        if (!deleted) return res.status(404).json({ message: "Proforma line not found" });
        // Sync — removed line releases its reservation
        await syncProformaReservations(db, companyId, lineToDelete.proformaId);
        res.json({ message: "Proforma line deleted" });
      } catch (error: unknown) {
        logger.error("Error deleting proforma line:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
