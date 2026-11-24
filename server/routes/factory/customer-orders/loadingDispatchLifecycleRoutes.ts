/**
 * Phase 6 — End Dispatch, discrepancy approval and controlled reopening.
 *
 * Option A: the only writes are dispatch status, closure history and audit
 * events. Main loading, inventory, invoice and ledger data stay untouched.
 */
import type { Express } from "express";
import { notifyFactoryCommitted } from "../../../lib/factoryLifecycleNotifications";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { parseId } from "../../../lib/parseId";
import { validateRequest } from "../../../lib/validateRequest";
import { hasLiveFinancialTripTx } from "../../../services/factory/dispatchTripFinancialGuards";
import { getScope, reason, refusal, rows, sendFailure, supervisor } from "./loadingDispatchLifecycleHelpers";
import { reopenDispatchInput } from "./loadingDispatchWriteSchemas";
import {
  registerFactoryLoadingDispatchLifecycleRoutesStep1,
  access,
} from "./registerFactoryLoadingDispatchLifecycleRoutesStep1";
import { registerFactoryLoadingDispatchLifecycleRoutesStep2 } from "./registerFactoryLoadingDispatchLifecycleRoutesStep2";

export function registerFactoryLoadingDispatchLifecycleRoutes(app: Express): void {
  const step1Result = registerFactoryLoadingDispatchLifecycleRoutesStep1(app);
  const { base } = step1Result;

  registerFactoryLoadingDispatchLifecycleRoutesStep2({ base }, app);

  app.post(base + "/reopen", requireAuth, access, validateRequest(reopenDispatchInput), async (req, res) => {
    try {
      const scope = await getScope(req);
      if (!supervisor(scope.role)) {
        refusal(403, "SUPERVISOR_ONLY", "Only Admin, Owner or Developer may reopen a completed dispatch");
      }
      const reopenReason = reason(req.body?.reason, 10);
      if (!reopenReason) refusal(400, "REOPEN_REASON_REQUIRED", "Enter a reopening reason (10–1,000 characters)");
      const result = await db.transaction(async (tx) => {
        const order = rows(
          await tx.execute(sql`
          SELECT id, status, deleted_at AS "deletedAt" FROM customer_orders
           WHERE company_id = ${scope.companyId} AND id = ${scope.orderId} FOR UPDATE
        `)
        )[0];
        if (!order) refusal(404, "LOADING_NOT_FOUND", "Loading not found");
        if (order.deletedAt || order.status === "CANCELLED")
          refusal(409, "LOADING_INACTIVE", "This loading cannot be reopened");
        const trip = rows(
          await tx.execute(sql`
          SELECT id, status FROM factory_loading_dispatches
           WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
             AND id = ${scope.dispatchId} FOR UPDATE
        `)
        )[0];
        if (!trip) refusal(404, "DISPATCH_NOT_FOUND", "Dispatch not found");
        if (trip.status !== "CLOSED") refusal(409, "NOT_CLOSED", "Only completed dispatches can be reopened");
        // A signed trip with a live customer receivable cannot be physically
        // reopened or rescanned without an approved financial reversal first.
        if (await hasLiveFinancialTripTx(tx, scope.companyId, scope.orderId, scope.dispatchId)) {
          refusal(
            409,
            "TRIP_FINANCIALLY_POSTED",
            "Reverse this trip's financial posting before reopening its barcode scans"
          );
        }

        const record = rows(
          await tx.execute(sql`
          SELECT id, revision FROM factory_loading_dispatch_closure_history
           WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
             AND dispatch_id = ${scope.dispatchId} AND reopened_at IS NULL
           ORDER BY revision DESC LIMIT 1 FOR UPDATE
        `)
        )[0];
        if (!record) refusal(409, "CLOSURE_NOT_FOUND", "No active closure record was found");
        await tx.execute(sql`
          UPDATE factory_loading_dispatch_closure_history
             SET reopened_at = NOW(), reopened_by_user_id = ${scope.userId},
                 reopened_by_username = ${scope.username},
                 reopen_reason = ${reopenReason}
           WHERE id = ${record.id}
        `);
        const changed = rows(
          await tx.execute(sql`
          UPDATE factory_loading_dispatches SET status = 'OPEN',
              closed_at = NULL, closed_by_user_id = NULL,
              reopened_at = NOW(), reopened_by_user_id = ${scope.userId},
              reopen_reason = ${reopenReason}, updated_at = NOW()
           WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
             AND id = ${scope.dispatchId} AND status = 'CLOSED'
          RETURNING id, status, reopened_at AS "reopenedAt"
        `)
        )[0];
        if (!changed) refusal(409, "NOT_CLOSED", "Dispatch is no longer closed");
        await tx.execute(sql`
          INSERT INTO factory_loading_dispatch_events
            (company_id, order_id, dispatch_id, event_type,
             actor_user_id, actor_username, event_data)
          VALUES (${scope.companyId}, ${scope.orderId}, ${scope.dispatchId},
                  'DISPATCH_REOPENED', ${scope.userId}, ${scope.username},
                  ${JSON.stringify({ closureId: String(record.id), revision: record.revision, reason: reopenReason })}::jsonb)
        `);
        return { ...changed, revision: record.revision, reopenedByUsername: scope.username };
      });
      notifyFactoryCommitted({
        eventType: "FACTORY_DISPATCH_TRIP_REOPENED",
        companyId: scope.companyId,
        entityType: "factory_loading_dispatch",
        entityId: scope.dispatchId,
        userId: scope.userId,
        reference: `Trip ${scope.dispatchId}, revision ${result.revision}`,
        title: "Factory dispatch trip reopened",
        revision: typeof result.revision === "number" ? result.revision : undefined,
      });
      return res.json(result);
    } catch (error) {
      return sendFailure(res, error, "Error reopening Factory truck dispatch");
    }
  });

  app.get(base + "/lifecycle", requireAuth, access, async (req, res) => {
    try {
      const scope = await getScope(req);
      const trip = rows(
        await db.execute(sql`
        SELECT id, status, dispatch_number AS "dispatchNumber",
               closed_at AS "closedAt", reopened_at AS "reopenedAt"
          FROM factory_loading_dispatches
         WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
           AND id = ${scope.dispatchId} LIMIT 1
      `)
      )[0];
      if (!trip) refusal(404, "DISPATCH_NOT_FOUND", "Dispatch not found");
      const history = rows(
        await db.execute(sql`
        SELECT id, revision, summary_snapshot AS "summary",
               issues_snapshot AS "issues",
               approved_with_discrepancies AS "approvedWithDiscrepancies",
               discrepancy_reason AS "discrepancyReason",
               closed_by_user_id AS "closedByUserId",
               closed_by_username AS "closedByUsername",
               closed_at AS "closedAt", reopened_at AS "reopenedAt",
               reopened_by_username AS "reopenedByUsername",
               reopen_reason AS "reopenReason"
          FROM factory_loading_dispatch_closure_history
         WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
           AND dispatch_id = ${scope.dispatchId}
         ORDER BY revision DESC
      `)
      );
      const events = rows(
        await db.execute(sql`
        SELECT id, event_type AS "eventType", actor_username AS "actorUsername",
               event_data AS "details", created_at AS "createdAt"
          FROM factory_loading_dispatch_events
         WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
           AND dispatch_id = ${scope.dispatchId}
         ORDER BY id DESC LIMIT 100
      `)
      );
      res.set("Cache-Control", "private, no-store");
      return res.json({ trip, closures: history, events, eventsLimitedTo: 100 });
    } catch (error) {
      return sendFailure(res, error, "Error reading Factory truck lifecycle history");
    }
  });

  // Snapshots are immutable across later loading changes and reopen cycles.
  app.get(base + "/lifecycle/closures/:closureId", requireAuth, access, async (req, res) => {
    try {
      const scope = await getScope(req);
      const closureId = parseId(req.params.closureId);
      if (closureId === null) refusal(400, "INVALID_CLOSURE", "Invalid closure record");
      const row = rows(
        await db.execute(sql`
        SELECT id, revision, close_fingerprint AS "fingerprint",
               comparison_snapshot AS "comparison", summary_snapshot AS "summary",
               issues_snapshot AS "issues",
               approved_with_discrepancies AS "approvedWithDiscrepancies",
               discrepancy_reason AS "discrepancyReason",
               closed_by_username AS "closedByUsername",
               closed_at AS "closedAt", reopened_at AS "reopenedAt",
               reopened_by_username AS "reopenedByUsername",
               reopen_reason AS "reopenReason"
          FROM factory_loading_dispatch_closure_history
         WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
           AND dispatch_id = ${scope.dispatchId} AND id = ${closureId}
         LIMIT 1
      `)
      )[0];
      if (!row) refusal(404, "CLOSURE_NOT_FOUND", "Closure history record not found");
      res.set("Cache-Control", "private, no-store");
      return res.json(row);
    } catch (error) {
      return sendFailure(res, error, "Error reading closure snapshot");
    }
  });
}
