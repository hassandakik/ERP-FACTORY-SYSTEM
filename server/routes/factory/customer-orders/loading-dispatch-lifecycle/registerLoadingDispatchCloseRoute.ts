import type { Raw, RequestScope } from "./loadingDispatchLifecycleHelpers";
// Extracted from ./loadingDispatchLifecycleRoutes.ts
import type { Express } from "express";
import { notifyFactoryCommitted } from "../../../../lib/factoryLifecycleNotifications";
import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { loadFactoryLoadingDispatchComparisonSnapshot } from "../../../../services/factory/customer-orders/loadingDispatchComparisonData";
import {
  evaluate,
  getScope,
  reason,
  refusal,
  rows,
  sendFailure,
  supervisor,
  writable,
} from "./loadingDispatchLifecycleHelpers";
import { closeDispatchInput } from "../shared/loadingDispatchWriteSchemas";
import type { registerLoadingDispatchClosePreviewRoute } from "./registerLoadingDispatchClosePreviewRoute";
import { access } from "./registerLoadingDispatchClosePreviewRoute";

export function registerLoadingDispatchCloseRoute(
  { base }: Pick<ReturnType<typeof registerLoadingDispatchClosePreviewRoute>, "base">,
  app: Express
) {
  // Once closed, scan/plan/edit routes already enforce OPEN. This endpoint
  // serializes with those writers by locking order first and trip second.
  app.post(base + "/close", requireAuth, access, validateRequest(closeDispatchInput), async (req, res) => {
    try {
      const scope = await getScope(req);
      if (!writable(scope.role)) refusal(403, "NO_CLOSE_PERMISSION", "This role cannot end a dispatch");
      if (
        !req.body ||
        typeof req.body !== "object" ||
        Array.isArray(req.body) ||
        req.body.confirm !== true ||
        typeof req.body.fingerprint !== "string" ||
        !/^[a-f0-9]{64}$/.test(req.body.fingerprint)
      ) {
        refusal(400, "CONFIRMATION_REQUIRED", "Refresh the close review and explicitly confirm End Dispatch");
      }
      const approvalReason = reason(req.body?.discrepancyReason, 10);
      const result = await db.transaction((tx) => closeDispatchTx(tx, scope, req.body.fingerprint, approvalReason));
      notifyFactoryCommitted({
        eventType: "FACTORY_DISPATCH_TRIP_CLOSED",
        companyId: scope.companyId,
        entityType: "factory_loading_dispatch",
        entityId: scope.dispatchId,
        userId: scope.userId,
        reference: `Trip ${result.dispatchNumber}, closure ${result.revision}`,
        title: "Factory dispatch trip closed",
        revision: typeof result.revision === "number" ? result.revision : undefined,
      });
      return res.status(200).json(result);
    } catch (error) {
      return sendFailure(res, error, "Error ending Factory truck dispatch");
    }
  });
}

function formatDispatchLabel(label: Raw) {
  return {
    companyName: label.companyName ?? null,
    customerName: label.customerName ?? null,
    proformaName: label.proformaName ?? null,
    containerNumber: label.containerNumber ?? null,
    status: label.loadingStatus ?? null,
  };
}

async function reviewDispatchClosure(
  tx: DbTransaction,
  scope: RequestScope,
  fingerprint: string,
  approvalReason: string | null
) {
  if (!writable(scope.role)) refusal(403, "NO_CLOSE_PERMISSION", "This role cannot end a dispatch");
  const order = rows(
    await tx.execute(sql`
          SELECT id, status, deleted_at AS "deletedAt" FROM customer_orders
           WHERE company_id = ${scope.companyId} AND id = ${scope.orderId} FOR UPDATE
        `)
  )[0];
  if (!order) refusal(404, "LOADING_NOT_FOUND", "Loading not found");
  if (order.deletedAt || order.status === "CANCELLED") {
    refusal(409, "LOADING_INACTIVE", "Cannot close a dispatch on a cancelled or deleted loading");
  }
  const lockedTrip = rows(
    await tx.execute(sql`
          SELECT id, status, dispatch_number AS "dispatchNumber",
                 truck_plate AS "truckPlate", driver_name AS "driverName",
                 destination, notes, container_number_snapshot AS "containerNumberSnapshot",
                 created_by_username AS "createdByUsername", created_at AS "createdAt"
            FROM factory_loading_dispatches
           WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
             AND id = ${scope.dispatchId} FOR UPDATE
        `)
  )[0];
  if (!lockedTrip) refusal(404, "DISPATCH_NOT_FOUND", "Dispatch not found for this loading");
  if (lockedTrip.status !== "OPEN") refusal(409, "ALREADY_CLOSED", "Only an open dispatch can be ended");

  const snapshot = await loadFactoryLoadingDispatchComparisonSnapshot(
    tx,
    scope.companyId,
    scope.orderId,
    scope.dispatchId
  );
  if (!snapshot || "notFoundTrip" in snapshot) refusal(404, "DISPATCH_NOT_FOUND", "Dispatch not found");
  const evaluation = evaluate(snapshot, scope.dispatchId);
  if (evaluation.fingerprint !== fingerprint) {
    refusal(
      409,
      "REVIEW_CHANGED",
      "Loaded bales, truck plans or scan records have changed. Refresh and review before ending this dispatch"
    );
  }
  if (!evaluation.hasAnyScans) {
    refusal(409, "EMPTY_DISPATCH", "At least one physically verified bale is required before ending a dispatch");
  }
  if (evaluation.needsApproval && !supervisor(scope.role)) {
    refusal(
      403,
      "SUPERVISOR_APPROVAL_REQUIRED",
      "A supervisor must review and approve these discrepancies before this dispatch can end"
    );
  }
  validateApprovalReason();
  return { lockedTrip, evaluation };
  function validateApprovalReason() {
    if (evaluation.needsApproval && !approvalReason) {
      refusal(400, "REASON_REQUIRED", "Describe the discrepancy approval in at least 10 characters (maximum 1,000)");
    }
  }
}

async function closeAndSnapshot(
  tx: DbTransaction,
  scope: RequestScope,
  { lockedTrip }: Awaited<ReturnType<typeof reviewDispatchClosure>>
) {
  const revisionRows = rows(
    await tx.execute(sql`
          SELECT COALESCE(MAX(revision), 0) + 1 AS "nextRevision"
            FROM factory_loading_dispatch_closure_history
           WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
             AND dispatch_id = ${scope.dispatchId}
        `)
  );
  const revision = Number(revisionRows[0]?.nextRevision ?? 1);
  const closed = rows(
    await tx.execute(sql`
          UPDATE factory_loading_dispatches
             SET status = 'CLOSED', closed_at = NOW(),
                 closed_by_user_id = ${scope.userId}, updated_at = NOW()
           WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
             AND id = ${scope.dispatchId} AND status = 'OPEN'
          RETURNING id, dispatch_number AS "dispatchNumber", status,
                    closed_at AS "closedAt"
        `)
  )[0];
  if (!closed) refusal(409, "ALREADY_CLOSED", "This dispatch has already been ended");

  // Capture physical scan evidence and truck identity at this closure.
  // Later reopen/edit/scan actions cannot change a signed manifest.
  const manifest = rows(
    await tx.execute(sql`
          SELECT s.id AS "scanId", s.bale_id AS "baleId",
                 s.bale_reference AS "baleReference",
                 s.article_code AS "articleCode", s.product_name AS "productName",
                 s.weight_kg AS "weightKg", s.scanned_by_username AS "scannedByUsername",
                 s.scanned_at AS "scannedAt"
            FROM factory_loading_dispatch_scans s
           WHERE s.company_id = ${scope.companyId} AND s.order_id = ${scope.orderId}
             AND s.dispatch_id = ${scope.dispatchId} AND s.removed_at IS NULL
           ORDER BY s.scanned_at, s.id
        `)
  );
  // Freeze human-readable loading labels as well as truck fields.
  // A later customer/proforma rename must not rewrite this manifest.
  const labelRows = rows(
    await tx.execute(sql`
          SELECT co.status AS "loadingStatus",
                 co.container_number AS "containerNumber",
                 c.legal_name AS "customerName", p.name AS "proformaName",
                 cmp.name AS "companyName"
            FROM customer_orders co
            LEFT JOIN customers c ON c.id = co.customer_id AND c.company_id = co.company_id
            LEFT JOIN customer_proformas p ON p.id = co.proforma_id_used AND p.company_id = co.company_id
            JOIN companies cmp ON cmp.id = co.company_id
           WHERE co.company_id = ${scope.companyId} AND co.id = ${scope.orderId}
           LIMIT 1
        `)
  );
  const label = labelRows[0] ?? {};
  const truckAtClosure = {
    dispatchId: String(lockedTrip.id),
    dispatchNumber: lockedTrip.dispatchNumber,
    truckPlate: lockedTrip.truckPlate,
    driverName: lockedTrip.driverName,
    destination: lockedTrip.destination,
    notes: lockedTrip.notes,
    containerNumberSnapshot: lockedTrip.containerNumberSnapshot,
    createdByUsername: lockedTrip.createdByUsername,
    createdAt: lockedTrip.createdAt,
    loadingMetadata: formatDispatchLabel(label),
  };
  return { revision, closed, manifest, truckAtClosure };
}
export async function closeDispatchTx(
  tx: DbTransaction,
  scope: RequestScope,
  fingerprint: string,
  approvalReason: string | null
) {
  const review = await reviewDispatchClosure(tx, scope, fingerprint, approvalReason);
  const { evaluation } = review;
  const { revision, closed, manifest, truckAtClosure } = await closeAndSnapshot(tx, scope, review);
  const summaryJson = JSON.stringify(evaluation.summary);
  const comparisonJson = JSON.stringify(evaluation.comparison);
  const issuesJson = JSON.stringify(evaluation.issues);
  const manifestJson = JSON.stringify(manifest);
  const truckJson = JSON.stringify(truckAtClosure);
  const recordLoadingClose = () =>
    tx.execute(sql`
          INSERT INTO factory_loading_dispatch_closure_history
            (company_id, order_id, dispatch_id, revision, close_fingerprint,
             comparison_snapshot, summary_snapshot, issues_snapshot,
             manifest_snapshot, truck_snapshot,
             approved_with_discrepancies, discrepancy_reason,
             closed_by_user_id, closed_by_username)
          VALUES (${scope.companyId}, ${scope.orderId}, ${scope.dispatchId},
                  ${revision}, ${evaluation.fingerprint}, ${comparisonJson}::jsonb,
                  ${summaryJson}::jsonb, ${issuesJson}::jsonb,
                  ${manifestJson}::jsonb, ${truckJson}::jsonb,
                  ${evaluation.needsApproval}, ${evaluation.needsApproval ? approvalReason : null},
                  ${scope.userId}, ${scope.username})
          RETURNING id, closed_at AS "closedAt"
        `);
  const history = rows(await recordLoadingClose())[0];
  if (!history) throw Error("No closure history returned");

  const recordLoadingEvent = () =>
    tx.execute(sql`
          INSERT INTO factory_loading_dispatch_events
            (company_id, order_id, dispatch_id, event_type,
             actor_user_id, actor_username, event_data)
          VALUES (${scope.companyId}, ${scope.orderId}, ${scope.dispatchId},
                  'DISPATCH_CLOSED', ${scope.userId}, ${scope.username},
                  ${JSON.stringify({
                    closureId: String(history.id),
                    revision,
                    fingerprint: evaluation.fingerprint,
                    approvedWithDiscrepancies: evaluation.needsApproval,
                    reason: evaluation.needsApproval ? approvalReason : null,
                    summary: evaluation.summary,
                    issues: evaluation.issues,
                  })}::jsonb)
        `);
  await recordLoadingEvent();
  return {
    id: closed.id,
    dispatchNumber: closed.dispatchNumber,
    status: closed.status,
    closedAt: closed.closedAt,
    closedByUsername: scope.username,
    revision,
    closureId: String(history.id),
    issues: evaluation.issues,
    approvedWithDiscrepancies: evaluation.needsApproval,
  };
}
