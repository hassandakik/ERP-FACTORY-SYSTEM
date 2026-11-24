/**
 * Factory container-loading dispatch foundation.
 *
 * Each trip is owned by ONE customer loading order in the active company.
 * Option A: create/list/read trips only; no mutations to loaded bales, stock,
 * invoices, proformas or accounting. Scanner/compare/close are later phases.
 */
import { notifyFactoryCommitted } from "../../../lib/factoryLifecycleNotifications";
import type { Express } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { resultRows } from "../../../lib/queryResult";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";

import { isUniqueViolation, parseOptionalText, parseTripNumber, resolveOrder } from "./loadingDispatchRouteHelpers";
import { registerFactoryLoadingDispatchRoutesStep1, loadingAccess } from "./registerFactoryLoadingDispatchRoutesStep1";
import { registerFactoryLoadingDispatchRoutesStep2 } from "./registerFactoryLoadingDispatchRoutesStep2";
import { validateRequest } from "../../../lib/validateRequest";
import { createDispatchInput } from "./loadingDispatchRoutesSchemas";

export function registerFactoryLoadingDispatchRoutes(app: Express): void {
  registerFactoryLoadingDispatchRoutesStep1(app);

  registerFactoryLoadingDispatchRoutesStep2(app);

  // Phase 1 create endpoint. Serializing by order-row lock assigns unique,
  // gap-safe trip numbers even when multiple dispatchers create at once.
  app.post(
    "/api/factory/customer-orders/:id/loading-dispatches",
    requireAuth,
    loadingAccess,
    validateRequest(createDispatchInput),
    async (req, res) => {
      try {
        const scope = await resolveOrder(req, res);
        if (!scope) return;
        if (["View Only", "Create Only"].includes(scope.state.role)) {
          return res.status(403).json({ message: "This Factory role cannot create truck dispatch trips" });
        }
        let requestedTripNumber: number | null;
        let notes: string | null;
        try {
          // Legacy clients can omit tripNumber and retain automatic numbering.
          requestedTripNumber = req.body?.tripNumber === undefined ? null : parseTripNumber(req.body.tripNumber);
          notes = parseOptionalText(req.body?.notes, "notes", 3000);
        } catch (error) {
          return res.status(400).json({ message: getErrorMessage(error) });
        }

        const actorUserId = String(scope.state.userId);
        const actorUsername = String(req.session.username || actorUserId);
        const created = await db.transaction(async (tx) => {
          // A row lock prevents concurrent trips from receiving the same number.
          const orderRows = await tx.execute(sql`
          SELECT id, status, container_number AS "containerNumber" FROM customer_orders
           WHERE id = ${scope.orderId} AND company_id = ${scope.state.companyId}
             AND deleted_at IS NULL
           FOR UPDATE
        `);
          const order = resultRows(orderRows)[0];
          if (!order) return { code: 404, message: "Loading not found" };
          if (!["DRAFT", "LOADING", "PENDING_VERIFICATION"].includes(String(order.status))) {
            return { code: 409, message: "Dispatch creation requires an active loading order" };
          }

          const nextRows = await tx.execute(sql`
          SELECT COALESCE(MAX(dispatch_number), 0) + 1 AS "nextNumber"
            FROM factory_loading_dispatches
           WHERE company_id = ${scope.state.companyId} AND order_id = ${scope.orderId}
        `);
          const nextNumber = requestedTripNumber ?? Number(resultRows(nextRows)[0]?.nextNumber || 1);
          const duplicateRows = await tx.execute(sql`
          SELECT id FROM factory_loading_dispatches
           WHERE company_id = ${scope.state.companyId} AND order_id = ${scope.orderId}
             AND dispatch_number = ${nextNumber}
           LIMIT 1
        `);
          if (resultRows(duplicateRows).length > 0) {
            return { code: 409, message: "Trip number already exists for this loading" };
          }
          const rows = await tx.execute(sql`
          INSERT INTO factory_loading_dispatches
            (company_id, order_id, container_number_snapshot, dispatch_number, status, notes,
             created_by_user_id, created_by_username)
          VALUES (${scope.state.companyId}, ${scope.orderId}, ${order.containerNumber ?? null}, ${nextNumber}, 'OPEN',
                  ${notes}, ${actorUserId}, ${actorUsername})
          RETURNING id, order_id AS "orderId", dispatch_number AS "dispatchNumber",
                    container_number_snapshot AS "containerNumberSnapshot",
                    status, truck_plate AS "truckPlate", driver_name AS "driverName",
                    destination, notes, created_at AS "createdAt"
        `);
          const dispatch = resultRows(rows)[0];
          if (!dispatch) throw new Error("Dispatch insert returned no record");
          await tx.execute(sql`
          INSERT INTO factory_loading_dispatch_events
            (company_id, order_id, dispatch_id, event_type,
             actor_user_id, actor_username, event_data)
          VALUES (${scope.state.companyId}, ${scope.orderId}, ${dispatch.id},
                  'CREATED', ${actorUserId}, ${actorUsername},
                  ${JSON.stringify({ dispatchNumber: nextNumber })}::jsonb)
        `);
          return { dispatch };
        });
        if ("code" in created && typeof created.code === "number") {
          return res.status(created.code).json({ message: created.message });
        }
        if (!("dispatch" in created) || !created.dispatch) {
          return res.status(500).json({ message: "Dispatch could not be created" });
        }
        notifyFactoryCommitted({
          eventType: "FACTORY_DISPATCH_TRIP_CREATED",
          companyId: scope.state.companyId,
          entityType: "factory_loading_dispatch",
          entityId: Number.isSafeInteger(Number(created.dispatch.id)) ? Number(created.dispatch.id) : undefined,
          userId: req.session.userId,
          reference: String(created.dispatch.dispatchNumber),
          title: "Factory dispatch trip created",
        });
        return res.status(201).json(created.dispatch);
      } catch (error) {
        logger.error("Error creating Factory loading dispatch", { error });
        if (isUniqueViolation(error))
          return res.status(409).json({ message: "Trip number already exists for this loading" });
        return res.status(500).json({ message: "Could not create dispatch trip" });
      }
    }
  );
}
