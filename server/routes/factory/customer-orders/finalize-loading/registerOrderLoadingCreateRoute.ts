import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import { factoryOperationalLocationRefusal } from "../../../../services/factory/operationalLocationPolicy";
// Extracted from ./loading.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { dispatchNotification } from "../../../../lib/notificationService";
import { getClientDate } from "../../../../lib/dateUtils";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { writeDaybookEntry } from "../../../../services/factory/helpers/factoryRecordHelpers";
import { acquireProformaCapacityTransactionLock } from "../../../../services/factory/customer-orders/proformaCapacityConcurrency";
import { guardProformaOrderCreation } from "../../../../services/factory/customer-orders/proformaCapacityWriteGuards";
import { customerOrders, customers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { isFactorySessionLocation } from "../../../../services/helpers/companyOwnership";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../../lib/validateRequest";
import { orderAnswer } from "../bookingInfo";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

// The loading screen sends numeric ids (locationId may be null when
// parseInt fails); the handler parseInts them and keeps its own
// required-field and location checks. The legacy offline queue can replay
// this route; it has always sent this same shape.
const idLike = z.union([z.number(), z.string()]);
const createLoadingInput = {
  query: emptyQuery,
  body: z.strictObject({
    customerId: idLike.nullable().optional(),
    proformaIdUsed: idLike.nullable().optional(),
    locationId: idLike.nullable().optional(),
    orderDate: z.string().nullable().optional(),
    containerNotes: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

export function registerOrderLoadingCreateRoute(app: Express) {
  app.post(
    "/api/factory/customer-orders-loading",
    requireAuth,
    validateRequest(createLoadingInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { customerId, proformaIdUsed, locationId, orderDate, containerNotes } = req.body;
        if (!customerId) return res.status(400).json({ message: "Customer is required" });
        if (!locationId) return res.status(400).json({ message: "Location is required" });
        if (!(await isFactorySessionLocation(req.session, locationId))) {
          return res.status(400).json({ message: "Location not found" });
        }

        const refusal = await factoryOperationalLocationRefusal(req, locationId);
        if (refusal) return res.status(403).json({ message: refusal });

        const parsedCustomerId = parseInt(customerId);
        const parsedProformaId = proformaIdUsed ? parseInt(proformaIdUsed) : null;

        // Capacity is checked and the order is inserted inside one locked
        // transaction. Checking outside it let two loadings for the same proforma
        // each read the last remaining slot and both take it.
        const creation = await db.transaction(async (tx) => {
          if (parsedProformaId) {
            await acquireProformaCapacityTransactionLock(tx, { companyId, proformaId: parsedProformaId });
            const guard = await guardProformaOrderCreation(tx, {
              companyId,
              proformaId: parsedProformaId,
              customerId: parsedCustomerId,
            });
            if (!guard.allowed) return { ok: false, rejection: guard } as const;
          }

          const [created] = await tx
            .insert(customerOrders)
            .values({
              companyId,
              customerId: parsedCustomerId,
              proformaIdUsed: parsedProformaId,
              locationId: parseInt(locationId),
              orderDate: orderDate || getClientDate(req),
              status: "LOADING",
              loadingStartedAt: new Date(),
              containerNotes: containerNotes || null,
            })
            .returning();
          return { ok: true, order: created } as const;
        });

        if (!creation.ok) {
          return res.status(creation.rejection.status).json(creation.rejection.body);
        }
        const order = creation.order;

        const [loadingCustomer] = await db
          .select({ legalName: customers.legalName })
          .from(customers)
          .where(eq(customers.id, parseInt(customerId)));
        const loadingToday = orderDate || getClientDate(req);
        await writeDaybookEntry(db, {
          companyId,
          txDate: loadingToday,
          txType: "LOADING_CREATED",
          referenceId: order.id,
          referenceTable: "customer_orders",
          description: `Loading started for customer: ${loadingCustomer?.legalName || customerId}`,
        });

        dispatchNotification({
          eventType: "LOADING_STARTED",
          title: "Loading Started",
          message: `New loading started for ${loadingCustomer?.legalName || "customer"}`,
          entityType: "customer_order",
          entityId: order.id,
          triggeredByUserId: req.session?.userId ?? null,
          companyId,
        }).catch(() => {
          // Notifications are best-effort; the loading is already created.
        });

        res.json(orderAnswer(req.session, order));
      } catch (error: unknown) {
        logger.error("Error creating loading order:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
