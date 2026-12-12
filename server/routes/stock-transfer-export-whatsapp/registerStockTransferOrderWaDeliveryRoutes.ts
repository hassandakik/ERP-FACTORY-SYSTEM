// Extracted from ./stockTransferOrderWaApprovalRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { requireAuth } from "../../auth";
import { pool } from "../../db";
import {
  queueStockTransferOrderWaDeliveries,
  stockTransferOrderWaDeliveryEnabled,
} from "../../services/stock-transfer-order-wa-delivery-worker/stockTransferOrderWaDeliveryWorker";
import { reconcileStockTransferOrderWaDelivery } from "../../services/stock-transfer-order-wa-delivery-reconciliation/stockTransferOrderWaDeliveryReconciliation";
import { actor, admins, errorResponse, idOf, senders } from "./registerStockTransferOrderWaReadinessRoutes";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { registerStockTransferOrderWaDestinationRoutes } from "./registerStockTransferOrderWaDestinationRoutes";

// parseStockTransferOrderDeliveryReconciliation checks the values.
const reconcileInput = {
  params: z.strictObject({ batchId: stringParam, recipientKind: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    action: z.string().optional(),
    expectedStatus: z.string().optional(),
    reason: z.string().optional(),
    checkedWhatsApp: z.boolean().optional(),
    checkedProvider: z.boolean().optional(),
    confirmedDelivered: z.boolean().optional(),
    confirmedNotDelivered: z.boolean().optional(),
    acknowledgeDuplicateRisk: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

export function registerStockTransferOrderWaDeliveryRoutes(app: Express) {
  registerStockTransferOrderWaDestinationRoutes(app);

  /**
   * Administrators can reconcile ONLY approved Stock Transfer Order batches,
   * scoped to the currently active ERP company. All review evidence is
   * immutable; none of these actions touch stock, vouchers or cost data.
   */
  app.get(
    "/api/stock-transfer-order/wa-approval/requests/:batchId/deliveries",
    requireAuth,
    admins,
    async (req, res) => {
      try {
        const a = await actor(req),
          batchId = idOf(req.params.batchId);
        if (!batchId) return res.status(400).json({ message: "Invalid approval batch." });
        const header = await pool.query(
          'SELECT b.id,b.batch_key AS "batchKey",b.status,' +
            'b.whatsapp_instance_id AS "whatsappInstanceId", ' +
            'b.request_message_id AS "requestMessageId", ' +
            'b.reviewed_at AS "reviewedAt",b.reviewed_by_phone_e164 AS "reviewedByPhone", ' +
            'd.name AS "destinationName" ' +
            "FROM stock_transfer_order_approval_batches b " +
            "JOIN locations d ON d.id=b.destination_location_id AND d.company_id=b.company_id " +
            "WHERE b.company_id=$1 AND b.id=$2",
          [a.companyId, batchId]
        );
        if (!header.rowCount) return res.status(404).json({ message: "Approval batch not found." });
        const [deliveries, events, workbook] = await Promise.all([
          pool.query(
            'SELECT id,recipient_kind AS "recipientKind",recipient_chat_id AS "recipientChatId",' +
              'status,attempt_count AS "attemptCount",manual_retry_count AS "manualRetryCount",' +
              'provider_message_id AS "providerMessageId",' +
              'workbook_sha256 AS "workbookSha256",filename,' +
              'accepted_at AS "acceptedAt",updated_at AS "updatedAt",last_error AS "lastError" ' +
              "FROM stock_transfer_order_approval_deliveries " +
              "WHERE company_id=$1 AND batch_id=$2 ORDER BY recipient_kind",
            [a.companyId, batchId]
          ),
          pool.query(
            'SELECT id,event_type AS "eventType",occurred_at AS "occurredAt",details ' +
              "FROM stock_transfer_order_approval_events " +
              "WHERE company_id=$1 AND batch_id=$2 AND event_type IN (" +
              "'delivery_queued','delivery_accepted','delivery_failed','delivery_uncertain'," +
              "'delivery_manually_verified','delivery_manual_retry') " +
              "ORDER BY id DESC LIMIT 60",
            [a.companyId, batchId]
          ),
          pool.query(
            'SELECT snapshot_sha256 AS "snapshotSha256",workbook_sha256 AS "workbookSha256",' +
              'filename,rendered_at AS "renderedAt" ' +
              "FROM stock_transfer_order_approval_workbooks " +
              "WHERE company_id=$1 AND batch_id=$2",
            [a.companyId, batchId]
          ),
        ]);
        return res.json({
          batch: header.rows[0],
          deliveries: deliveries.rows,
          events: events.rows,
          workbook: workbook.rows[0] || null,
          deliveryEnabled: stockTransferOrderWaDeliveryEnabled(),
        });
      } catch (e) {
        return errorResponse(res, e);
      }
    }
  );

  app.post(
    "/api/stock-transfer-order/wa-approval/requests/:batchId/deliveries/:recipientKind/reconcile",
    requireAuth,
    admins,
    validateRequest(reconcileInput),
    async (req, res) => {
      try {
        const a = await actor(req),
          batchId = idOf(req.params.batchId);
        const recipientKind = req.params.recipientKind;
        if (!batchId || !["approval_group", "destination"].includes(recipientKind)) {
          return res.status(400).json({ message: "Select a valid delivery and approved batch." });
        }
        const result = await reconcileStockTransferOrderWaDelivery({
          companyId: a.companyId,
          batchId,
          recipientKind: recipientKind as "approval_group" | "destination",
          actorId: String(a.userId),
          payload: req.body,
        });
        if (result.status === "pending") {
          // A fresh, explicitly authorized attempt uses the original frozen
          // destination and the same stored Excel; the durable sweep retries.
          queueStockTransferOrderWaDeliveries(batchId);
        }
        return res.json(result);
      } catch (e) {
        return errorResponse(res, e);
      }
    }
  );

  app.get("/api/stock-transfer-order/wa-approval/recent", requireAuth, senders, async (req, res) => {
    try {
      const a = await actor(req);
      const result = await pool.query(
        'SELECT b.id,b.batch_key AS "batchKey",' +
          "CASE WHEN b.status='requested' AND EXISTS (" +
          "SELECT 1 FROM stock_transfer_order_approval_events ev " +
          "WHERE ev.company_id=b.company_id AND ev.batch_id=b.id AND ev.event_type='done_received'" +
          ") THEN 'done_received' " +
          "WHEN b.status='requested' AND EXISTS (" +
          "SELECT 1 FROM stock_transfer_order_approval_events ev " +
          "WHERE ev.company_id=b.company_id AND ev.batch_id=b.id AND ev.event_type='decline_received'" +
          ") THEN 'decline_received' " +
          "WHEN b.status='draft' AND EXISTS (" +
          "SELECT 1 FROM stock_transfer_order_approval_events ev " +
          "WHERE ev.company_id=b.company_id AND ev.batch_id=b.id " +
          "AND ev.event_type='ignored' AND ev.details->>'reason'='request_send_uncertain' " +
          ") THEN 'uncertain' ELSE b.status END AS status," +
          'b.requested_at AS "requestedAt",b.reviewed_at AS "reviewedAt",' +
          'b.reviewed_by_phone_e164 AS "reviewedByPhone",' +
          'd.name AS "destinationName",COUNT(DISTINCT bi.transfer_id)::int AS "orderCount", ' +
          'COUNT(DISTINCT br.revision_id)::int AS "revisionCount", ' +
          "(SELECT COALESCE(json_agg(json_build_object(" +
          "'recipientKind',del.recipient_kind,'status',del.status," +
          "'attemptCount',del.attempt_count,'lastError',del.last_error," +
          "'acceptedAt',del.accepted_at) ORDER BY del.recipient_kind),'[]'::json) " +
          "FROM stock_transfer_order_approval_deliveries del " +
          "WHERE del.company_id=b.company_id AND del.batch_id=b.id) AS deliveries " +
          "FROM stock_transfer_order_approval_batches b " +
          "JOIN locations d ON d.id=b.destination_location_id AND d.company_id=b.company_id " +
          "JOIN stock_transfer_order_approval_batch_items bi ON bi.batch_id=b.id AND bi.company_id=b.company_id " +
          "LEFT JOIN stock_transfer_order_approval_batch_revisions br ON br.company_id=b.company_id AND br.batch_id=b.id " +
          "WHERE b.company_id=$1 GROUP BY b.id,d.name ORDER BY b.id DESC LIMIT 15",
        [a.companyId]
      );
      return res.json({ batches: result.rows });
    } catch (e) {
      return errorResponse(res, e);
    }
  });
}
