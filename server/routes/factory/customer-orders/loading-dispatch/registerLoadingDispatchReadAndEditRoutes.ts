// Extracted from ./loadingDispatchRoutes.ts
import type { Express } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { requireFactoryTabAccess } from "../../../../lib/factoryAccessControl";
import { parseId } from "../../../../lib/parseId";
import { resultRows } from "../../../../lib/queryResult";
import { getErrorMessage, sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { isUniqueViolation, parseOptionalText, parseTripNumber, resolveOrder } from "./loadingDispatchRouteHelpers";
import { validateRequest } from "../../../../lib/validateRequest";
import { updateDispatchInput } from "./loadingDispatchRoutesSchemas";

export const loadingAccess = requireFactoryTabAccess("factory/invoicing", "hide_invoicing_loadings_tab");

export function registerLoadingDispatchReadAndEditRoutes(app: Express) {
  // List every independent truck trip linked to this exact loading/order.
  app.get("/api/factory/customer-orders/:id/loading-dispatches", requireAuth, loadingAccess, async (req, res) => {
    try {
      const scope = await resolveOrder(req, res);
      if (!scope) return;

      const rows = await db.execute(sql`
        SELECT d.id, d.company_id AS "companyId", d.order_id AS "orderId",
               d.dispatch_number AS "dispatchNumber", d.status,
               d.container_number_snapshot AS "containerNumberSnapshot",
               d.truck_plate AS "truckPlate", d.driver_name AS "driverName",
               d.destination, d.notes,
               d.created_by_user_id AS "createdByUserId",
               d.created_by_username AS "createdByUsername",
               d.created_at AS "createdAt", d.updated_at AS "updatedAt",
               d.closed_at AS "closedAt",
               (SELECT COUNT(*)::integer FROM factory_loading_dispatch_scans s
                 WHERE s.dispatch_id = d.id AND s.company_id = d.company_id
                   AND s.order_id = d.order_id AND s.removed_at IS NULL) AS "scannedBales",
               (SELECT COALESCE(SUM(s.weight_kg), 0)::text FROM factory_loading_dispatch_scans s
                 WHERE s.dispatch_id = d.id AND s.company_id = d.company_id
                   AND s.order_id = d.order_id AND s.removed_at IS NULL) AS "scannedWeightKg"
          FROM factory_loading_dispatches d
         WHERE d.company_id = ${scope.state.companyId}
           AND d.order_id = ${scope.orderId}
           AND d.status <> 'CANCELLED'
         ORDER BY d.dispatch_number DESC
      `);
      res.set("Cache-Control", "private, no-store");
      res.set("X-Factory-Dispatch-API", "v1");
      res.json({
        orderId: scope.orderId,
        containerNumber: scope.order.containerNumber,
        dispatches: resultRows(rows),
      });
    } catch (error) {
      logger.error("Error listing Factory loading dispatches", { error });
      sendHttpError(res, error, { message: "Could not load dispatch trips" });
    }
  });

  // Read one trip without exposing trips linked to other companies/orders.
  app.get(
    "/api/factory/customer-orders/:id/loading-dispatches/:dispatchId",
    requireAuth,
    loadingAccess,
    async (req, res) => {
      try {
        const scope = await resolveOrder(req, res);
        if (!scope) return;
        const dispatchId = parseId(req.params.dispatchId);
        if (dispatchId === null) return res.status(400).json({ message: "Invalid dispatch ID" });

        const rows = await db.execute(sql`
        SELECT d.id, d.company_id AS "companyId", d.order_id AS "orderId",
               d.dispatch_number AS "dispatchNumber", d.status,
               d.truck_plate AS "truckPlate", d.driver_name AS "driverName",
               d.destination, d.notes, d.created_by_user_id AS "createdByUserId",
               d.created_by_username AS "createdByUsername",
               d.created_at AS "createdAt", d.updated_at AS "updatedAt",
               d.closed_at AS "closedAt", d.closed_by_user_id AS "closedByUserId",
               d.reopened_at AS "reopenedAt", d.reopen_reason AS "reopenReason"
          FROM factory_loading_dispatches d
         WHERE d.id = ${dispatchId} AND d.company_id = ${scope.state.companyId}
           AND d.order_id = ${scope.orderId}
           AND d.status <> 'CANCELLED'
         LIMIT 1
      `);
        const dispatch = resultRows(rows)[0];
        if (!dispatch) return res.status(404).json({ message: "Dispatch not found for this loading" });
        return res.json({ ...dispatch, containerNumber: scope.order.containerNumber });
      } catch (error) {
        logger.error("Error reading Factory loading dispatch", { error });
        return sendHttpError(res, error, { message: "Could not load dispatch trip" });
      }
    }
  );

  // Phase 2: update trip metadata only. Never touch main loading, bale
  // inventory, accounting, status/finalization or another company's trips.
  app.patch(
    "/api/factory/customer-orders/:id/loading-dispatches/:dispatchId",
    requireAuth,
    loadingAccess,
    validateRequest(updateDispatchInput),
    async (req, res) => {
      try {
        const scope = await resolveOrder(req, res);
        if (!scope) return;
        if (["View Only", "Create Only"].includes(scope.state.role)) {
          return res.status(403).json({ message: "This Factory role cannot modify dispatch trips" });
        }
        const dispatchId = parseId(req.params.dispatchId);
        if (dispatchId === null) return res.status(400).json({ message: "Invalid dispatch ID" });
        const editable = ["tripNumber", "notes"] as const;
        const matchesBody = () => req.body && typeof req.body === "object" && !Array.isArray(req.body);
        const body: Record<string, unknown> = matchesBody() ? req.body : {};
        const provided = Object.keys(body);
        if (provided.length === 0 || provided.some((key) => !editable.includes(key as (typeof editable)[number]))) {
          return res.status(400).json({ message: "Only tripNumber and notes may be updated" });
        }
        let tripNumber: number | undefined;
        let notes: string | null | undefined;
        try {
          if (Object.prototype.hasOwnProperty.call(body, "tripNumber")) {
            tripNumber = parseTripNumber(body.tripNumber);
          }
          if (Object.prototype.hasOwnProperty.call(body, "notes")) {
            notes = parseOptionalText(body.notes, "notes", 3000);
          }
        } catch (error) {
          return res.status(400).json({ message: getErrorMessage(error) });
        }

        const actorUserId = String(scope.state.userId);
        const actorUsername = String(req.session.username || actorUserId);
        const result = await db.transaction(async (tx) => {
          // Serialize number edits with creates for this loading.
          await tx.execute(sql`
          SELECT id FROM customer_orders
           WHERE id = ${scope.orderId} AND company_id = ${scope.state.companyId}
           FOR UPDATE
        `);
          const locked = await tx.execute(sql`
          SELECT id, status, dispatch_number AS "dispatchNumber", notes
            FROM factory_loading_dispatches
           WHERE id = ${dispatchId} AND company_id = ${scope.state.companyId}
             AND order_id = ${scope.orderId}
           FOR UPDATE
        `);
          const previous = resultRows(locked)[0];
          if (!previous) return { httpStatus: 404, message: "Dispatch not found for this loading" };
          if (previous.status !== "OPEN") return { httpStatus: 409, message: "Only open dispatches may be edited" };

          const nextNumber = tripNumber ?? Number(previous.dispatchNumber);
          const nextNotes = notes !== undefined ? notes : previous.notes;
          const changes: Record<string, { old: unknown; new: unknown }> = {};
          if (tripNumber !== undefined && nextNumber !== Number(previous.dispatchNumber)) {
            const collision = await tx.execute(sql`
            SELECT id FROM factory_loading_dispatches
             WHERE company_id = ${scope.state.companyId} AND order_id = ${scope.orderId}
               AND dispatch_number = ${nextNumber} AND id <> ${dispatchId}
             LIMIT 1
          `);
            if (resultRows(collision).length > 0) {
              return { httpStatus: 409, message: "Trip number already exists for this loading" };
            }
            changes.tripNumber = { old: Number(previous.dispatchNumber), new: nextNumber };
          }
          if (notes !== undefined && nextNotes !== previous.notes) {
            changes.notes = { old: previous.notes ?? null, new: nextNotes ?? null };
          }
          if (Object.keys(changes).length === 0) return { trip: previous };

          const updated = await tx.execute(sql`
          UPDATE factory_loading_dispatches
             SET dispatch_number = ${nextNumber}, notes = ${nextNotes}, updated_at = NOW()
           WHERE id = ${dispatchId} AND company_id = ${scope.state.companyId}
             AND order_id = ${scope.orderId} AND status = 'OPEN'
          RETURNING id, order_id AS "orderId", dispatch_number AS "dispatchNumber",
                    status, notes, updated_at AS "updatedAt"
        `);
          const trip = resultRows(updated)[0];
          if (!trip) throw new Error("Dispatch metadata update lost concurrent status lock");
          await tx.execute(sql`
          INSERT INTO factory_loading_dispatch_events
            (company_id, order_id, dispatch_id, event_type,
             actor_user_id, actor_username, event_data)
          VALUES (${scope.state.companyId}, ${scope.orderId}, ${dispatchId},
                  'DETAILS_UPDATED', ${actorUserId}, ${actorUsername},
                  ${JSON.stringify(changes)}::jsonb)
        `);
          return { trip };
        });
        if ("httpStatus" in result && typeof result.httpStatus === "number") {
          return res.status(result.httpStatus).json({ message: result.message });
        }
        return res.json(result.trip);
      } catch (error) {
        logger.error("Error updating Factory loading dispatch metadata", { error });
        if (isUniqueViolation(error))
          return res.status(409).json({ message: "Trip number already exists for this loading" });
        return sendHttpError(res, error, { message: "Could not update dispatch details" });
      }
    }
  );
}
