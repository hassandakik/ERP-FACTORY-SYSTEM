import { factoryOperationalLocationPolicy } from "../../../services/factory/operationalLocationPolicy";
/**
 * factoryInvoiceLoadingRoutes: InvoiceLoadingSession endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { operationalLocationAllowed, BEIRUT_PORT_ONLY_MESSAGE } from "@shared/factoryOperationalLocation";
import { parseId, parseOptionalId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import {
  customerOrders,
  customerOrderBales,
  factoryInvoiceLoadingSessions,
  factoryInvoiceLoadingBales,
} from "@shared/schema";
import { eq, and, sql, ne } from "drizzle-orm";

import { getCompanyId } from "./_helpers";
import { buildLoadingSummary } from "../../../services/factory/invoice-loading/invoiceLoadingRecords";
import { isFactorySessionLocation } from "../../../services/helpers/companyOwnership";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

// parseId() still checks the id. locationId goes through
// isFactorySessionLocation (Number) and parseInt.
const createLoadingSessionInput = {
  params: z.strictObject({ invoiceId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    locationId: z.union([z.number(), z.string()]).nullable().optional(),
    truckNo: z.string().nullable().optional(),
    driverName: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

const FULLY_LOADED_MESSAGE = "This invoice is fully loaded — all bales have been assigned to loading sessions";

export function registerInvoiceLoadingSessionRoutes(app: Express) {
  // GET /api/factory/invoices/:invoiceId/loading-summary
  app.get("/api/factory/invoices/:invoiceId/loading-summary", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const invoiceId = parseId(req.params.invoiceId);

      if (invoiceId === null) return res.status(400).json({ message: "Invalid id" });
      if (isNaN(invoiceId)) return res.status(400).json({ message: "Invalid invoice ID" });

      // The scanner opens without knowing the session it will resume, so it asks for the open one.
      const resumesOpenSession = req.query.sessionId === "open";
      const activeSessionId = resumesOpenSession ? "open" : (parseOptionalId(req.query.sessionId) ?? undefined);

      const summary = await buildLoadingSummary(invoiceId, companyId, activeSessionId);
      if (!summary) return res.status(404).json({ message: "Invoice not found" });

      res.json(summary);
    } catch (error: unknown) {
      logger.error("loading-summary error:", { error: error });
      sendHttpError(res, error);
    }
  });

  // POST /api/factory/invoices/:invoiceId/loading-sessions
  app.post(
    "/api/factory/invoices/:invoiceId/loading-sessions",
    requireAuth,
    validateRequest(createLoadingSessionInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const invoiceId = parseId(req.params.invoiceId);

        if (invoiceId === null) return res.status(400).json({ message: "Invalid id" });
        if (isNaN(invoiceId)) return res.status(400).json({ message: "Invalid invoice ID" });

        // Validate invoice
        const [invoice] = await db
          .select()
          .from(customerOrders)
          .where(and(eq(customerOrders.id, invoiceId), eq(customerOrders.companyId, companyId)));

        if (!invoice) return res.status(404).json({ message: "Invoice not found" });
        if (invoice.status !== "FINALIZED") {
          return res.status(400).json({ message: "Only FINALIZED invoices can have loading sessions" });
        }

        // Check there are invoice bales
        const invoiceBales = await db
          .select({ baleId: customerOrderBales.baleId })
          .from(customerOrderBales)
          .where(eq(customerOrderBales.orderId, invoiceId));

        if (invoiceBales.length === 0) {
          return res.status(400).json({ message: "This invoice has no bales to load" });
        }

        // Check if invoice is fully loaded (all bales loaded in active sessions)
        const activeSessionRows = await db
          .select({ id: factoryInvoiceLoadingSessions.id })
          .from(factoryInvoiceLoadingSessions)
          .where(
            and(
              eq(factoryInvoiceLoadingSessions.invoiceId, invoiceId),
              eq(factoryInvoiceLoadingSessions.companyId, companyId)
            )
          );

        // All sessions count here; cancelled ones are excluded from the loaded total below.
        if (activeSessionRows.length > 0) {
          const [loadedCount] = await db
            .select({ count: sql<number>`COUNT(DISTINCT ${factoryInvoiceLoadingBales.baleId})` })
            .from(factoryInvoiceLoadingBales)
            .innerJoin(
              factoryInvoiceLoadingSessions,
              eq(factoryInvoiceLoadingBales.sessionId, factoryInvoiceLoadingSessions.id)
            )
            .where(
              and(
                eq(factoryInvoiceLoadingBales.invoiceId, invoiceId),
                ne(factoryInvoiceLoadingSessions.status, "CANCELLED")
              )
            );

          const loaded = getLoaded(loadedCount);
          if (loaded >= invoiceBales.length) {
            return res.status(400).json({ message: FULLY_LOADED_MESSAGE });
          }
        }

        // Create session
        const userId = getUserId(req);
        const username = getUsername(req);
        const { locationId, truckNo, driverName, notes } = req.body;
        if (locationId && !(await isFactorySessionLocation(req.session, locationId))) {
          return res.status(400).json({ message: "Location not found" });
        }

        const locationPolicy = await factoryOperationalLocationPolicy(req);
        const effectiveLocationId = locationId || (locationPolicy.restricted ? locationPolicy.allowedLocationId : null);
        if (!operationalLocationAllowed(locationPolicy, effectiveLocationId))
          return res.status(403).json({ message: BEIRUT_PORT_ONLY_MESSAGE });
        const buildValuesInput = () => ({
          companyId,
          invoiceId,
          customerId: invoice.customerId,
          locationId: effectiveLocationId ? Number(effectiveLocationId) : null,
          status: "OPEN",
          truckNo: truckNo || null,
          driverName: driverName || null,
          notes: notes || null,
          createdBy: userId || null,
          createdByName: username,
        });
        const [session] = await db.insert(factoryInvoiceLoadingSessions).values(buildValuesInput()).returning();

        const summary = await buildLoadingSummary(invoiceId, companyId, session.id);
        res.status(201).json({ session, summary });
      } catch (error: unknown) {
        logger.error("create loading session error:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}

function getLoaded(loadedCount: { count: number }) {
  return Number(loadedCount?.count || 0);
}

function getUsername(req: Request) {
  return req.user?.username ?? "";
}

function getUserId(req: Request) {
  return req.user?.id ?? null;
}
