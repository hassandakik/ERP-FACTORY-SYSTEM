import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { factoryOperationalLocationRefusal } from "../../../services/factory/operationalLocationPolicy";
/**
 * factoryCustomerProformaRoutes: FactoryCustomerProformaLoading endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { requireAuth } from "../../../auth";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { createLoadingInput } from "./customerProformaRouteSchemas";
import {
  createLoadingFromProformaAtomically,
  CreateLoadingFromProformaError,
} from "../../../services/factory/customer-proformas/createLoadingAtomic";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerFactoryCustomerProformaLoadingRoutes(app: Express) {
  // Create a pending loading from a proforma — auto-adds matching bales from stock.
  // The service owns the transaction so the proforma-capacity lock, physical-bale
  // locks, order creation, bale links, totals, reservations, and daybook entry all
  // commit or roll back together.
  app.post(
    "/api/factory/customer-proformas/:id/create-loading",
    requireAuth,
    validateRequest(createLoadingInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const proformaId = validatedInput(req, createLoadingInput).params.id;

        const locationId = Number.parseInt(String(req.body.locationId ?? ""), 10);
        if (!Number.isInteger(locationId) || locationId <= 0) {
          return res.status(400).json({ message: "locationId is required" });
        }

        const refusal = await factoryOperationalLocationRefusal(req, locationId);
        if (refusal) return res.status(403).json({ message: refusal });

        const result = await createLoadingFromProformaAtomically({
          companyId,
          proformaId,
          locationId,
          orderDate: req.body.orderDate || getClientDate(req),
        });

        res.json(result);
      } catch (error: unknown) {
        logger.error("Error creating loading from proforma:", { error });
        if (error instanceof CreateLoadingFromProformaError) {
          return res.status(error.status).json({ message: error.message, ...(error.details ?? {}) });
        }
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
