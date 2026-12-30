// Extracted from ./loadingDispatchRoutes.ts
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { parseId } from "../../../../lib/parseId";
import { resultRows } from "../../../../lib/queryResult";
import { logger } from "../../../../lib/logger";
import { resolveOrder } from "./loadingDispatchRouteHelpers";
import { loadingAccess } from "./registerLoadingDispatchReadAndEditRoutes";
import { validateRequest } from "../../../../lib/validateRequest";
import { cancelDispatchInput } from "./loadingDispatchRoutesSchemas";
import { sendHttpError } from "../../../../lib/httpHandlers";

export function registerLoadingDispatchCancelRoute(app: Express) {
  // "Delete Dispatch" archives an open trip, including a previously closed
  // trip that a supervisor has explicitly reopened. Preserve all signed closure
  // revisions and audit evidence; release only active scans and reservations
  // without changing the parent loading or accounting.
  app.post(
    "/api/factory/customer-orders/:id/loading-dispatches/:dispatchId/cancel",
    requireAuth,
    loadingAccess,
    validateRequest(cancelDispatchInput),
    async (req, res) => {
      try {
        const scope = await resolveOrder(req, res);
        if (!scope) return;
        if (!hasRolePermissionIgnoringCase(scope.state.role.trim(), "company.privileged")) {
          return res.status(403).json({ message: "Only Admin, Owner or Developer may delete dispatches" });
        }
        const dispatchId = parseId(req.params.dispatchId);
        if (dispatchId === null) return res.status(400).json({ message: "Invalid dispatch ID" });
        const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
        if (reason.length < 3 || reason.length > 500) {
          return res.status(400).json({ message: "Enter a deletion reason (3–500 characters)" });
        }
        const actorUserId = String(scope.state.userId);
        const actorUsername = String(req.session.username || actorUserId);
        const companyId = scope.state.companyId;
        const orderId = scope.orderId;
        const outcome = await db.transaction(async (tx) => {
          const order = resultRows(
            await tx.execute(sql`
            SELECT id, status, deleted_at AS "deletedAt", invoice_number AS "invoiceNumber"
              FROM customer_orders WHERE company_id = ${companyId}
              AND id = ${orderId} FOR UPDATE
          `)
          )[0];
          if (!order) return { status: 404, message: "Loading not found" };
          if (
            order.deletedAt ||
            order.invoiceNumber ||
            !["DRAFT", "LOADING", "PENDING_VERIFICATION"].includes(String(order.status))
          ) {
            return { status: 409, message: "This loading is already finalized or inactive" };
          }
          const trip = resultRows(
            await tx.execute(sql`
            SELECT id, status, dispatch_number AS "dispatchNumber"
              FROM factory_loading_dispatches
             WHERE id = ${dispatchId} AND company_id = ${companyId}
               AND order_id = ${orderId} FOR UPDATE
          `)
          )[0];
          if (!trip) return { status: 404, message: "Dispatch not found" };
          if (trip.status !== "OPEN") {
            return { status: 409, message: "Only open, unfinalized dispatches can be deleted" };
          }
          // Reopening records a reason and timestamp on the signed closure
          // without altering its frozen snapshot. An OPEN trip with only
          // reopened closures may be archived; an unreopened closure must not
          // be bypassed by a stale/inconsistent dispatch status.
          const activeClosures = resultRows(
            await tx.execute(sql`
            SELECT id FROM factory_loading_dispatch_closure_history
             WHERE company_id = ${companyId} AND order_id = ${orderId}
               AND dispatch_id = ${dispatchId} AND reopened_at IS NULL LIMIT 1
          `)
          );
          if (activeClosures.length) {
            return { status: 409, message: "Reopen this completed dispatch before deleting it" };
          }
          // A signed all-truck reconciliation locks the physical evidence,
          // even if the loading status was subsequently changed.
          const reconciliationSchema = resultRows(
            await tx.execute(sql`
            SELECT to_regclass('public.factory_dispatch_order_consolidations') IS NOT NULL
                   AND EXISTS (
                     SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public'
                        AND table_name = 'factory_dispatch_order_consolidations'
                        AND column_name = 'reconciled_at'
                   ) AS installed
          `)
          )[0];
          if (reconciliationSchema?.installed === true) {
            const signed = resultRows(
              await tx.execute(sql`
              SELECT id FROM factory_dispatch_order_consolidations
               WHERE company_id = ${companyId} AND order_id = ${orderId}
                 AND reconciled_at IS NOT NULL AND status IN ('DRAFT', 'FINALIZED')
               LIMIT 1
            `)
            );
            if (signed.length) {
              return {
                status: 409,
                message: "This loading has a signed all-truck reconciliation and its dispatches cannot be deleted",
              };
            }
          }
          // A completed reversal has already offset its posting. Archiving the
          // physical trip preserves that financial row and both voucher links.
          // Draft, posted and consolidated finances still block deletion.
          const schema = resultRows(
            await tx.execute(sql`
            SELECT to_regclass('public.factory_dispatch_trip_financials') IS NOT NULL AS installed
          `)
          )[0];
          if (schema?.installed === true) {
            const finances = resultRows(
              await tx.execute(sql`
              SELECT id FROM factory_dispatch_trip_financials
               WHERE company_id = ${companyId} AND order_id = ${orderId}
                 AND dispatch_id = ${dispatchId} AND status <> 'REVERSED' LIMIT 1
            `)
            );
            if (finances.length) {
              return { status: 409, message: "This dispatch has financial records and cannot be deleted" };
            }
          }

          const removedScans = resultRows(
            await tx.execute(sql`
            UPDATE factory_loading_dispatch_scans
               SET removed_at = NOW(), removed_by_user_id = ${actorUserId},
                   removal_reason = ${"Dispatch deleted: " + reason}
             WHERE company_id = ${companyId} AND order_id = ${orderId}
               AND dispatch_id = ${dispatchId} AND removed_at IS NULL
             RETURNING id::text AS id
          `)
          );
          const releasedBales = resultRows(
            await tx.execute(sql`
            UPDATE factory_loading_dispatch_expected_bales
               SET removed_at = NOW(), removed_by_user_id = ${actorUserId},
                   removal_reason = ${"Dispatch deleted: " + reason}
             WHERE company_id = ${companyId} AND order_id = ${orderId}
               AND dispatch_id = ${dispatchId} AND removed_at IS NULL
             RETURNING id::text AS id
          `)
          );
          const removedTargets = resultRows(
            await tx.execute(sql`
            DELETE FROM factory_loading_dispatch_expected_articles
             WHERE company_id = ${companyId} AND order_id = ${orderId}
               AND dispatch_id = ${dispatchId} RETURNING id
          `)
          );
          const updated = resultRows(
            await tx.execute(sql`
            UPDATE factory_loading_dispatches
               SET status = 'CANCELLED', updated_at = NOW()
             WHERE id = ${dispatchId} AND company_id = ${companyId}
               AND order_id = ${orderId} AND status = 'OPEN'
             RETURNING id
          `)
          );
          if (!updated.length) throw new Error("Dispatch changed during cancellation");
          await tx.execute(sql`
            INSERT INTO factory_loading_dispatch_events
              (company_id, order_id, dispatch_id, event_type,
               actor_user_id, actor_username, event_data)
            VALUES (${companyId}, ${orderId}, ${dispatchId},
              'DISPATCH_CANCELLED', ${actorUserId}, ${actorUsername},
              ${JSON.stringify({
                reason,
                dispatchNumber: Number(trip.dispatchNumber),
                removedScanIds: removedScans.map((s) => String(s.id)),
                previouslyClosed: false,
                releasedExpectedBales: releasedBales.length,
                removedArticleTargets: removedTargets.length,
              })}::jsonb)
          `);
          return { success: true, removedScans: removedScans.length };
        });
        if ("status" in outcome && typeof outcome.status === "number") {
          return res.status(outcome.status).json({ message: outcome.message });
        }
        return res.json(outcome);
      } catch (error) {
        logger.error("Error cancelling Factory loading dispatch", { error });
        return sendHttpError(res, error, { message: "Dispatch deletion failed; no partial changes were committed" });
      }
    }
  );
}
