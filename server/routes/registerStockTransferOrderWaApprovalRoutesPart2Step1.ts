// Extracted from ./registerStockTransferOrderWaApprovalRoutesPart2.ts
import type { Express } from "express";
import { requireAuth } from "../auth";
import { pool } from "../db";
import { logger } from "../lib/logger";
import {
  actor,
  admins,
  errorResponse,
  idOf,
  recipientPattern,
  senders,
} from "./registerStockTransferOrderWaApprovalRoutesPart1";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../lib/validateRequest";

// The handlers keep their own id, value and message checks; these declare only
// the fields client/src/pages/settings/StockTransferOrderApprovalSettings.tsx,
// StockTransferOrderApprovalRequestPanel.tsx and
// StockTransferOrderWaDeliveryReconciliation.tsx send.
const destinationInput = {
  params: z.strictObject({ destinationId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ chatId: z.string().nullable().optional(), enabled: z.boolean().optional() }),
} satisfies RequestSchemas;

const enrollLegacyInput = {
  query: emptyQuery,
  body: z.strictObject({
    destinationLocationId: z.union([z.number(), z.string()]).nullable().optional(),
    transferIds: z.array(z.number()).optional(),
    acknowledge: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

export function registerStockTransferOrderWaApprovalRoutesPart2Step1(app: Express) {
  app.put(
    "/api/stock-transfer-order/wa-approval/destinations/:destinationId",
    requireAuth,
    admins,
    validateRequest(destinationInput),
    async (req, res) => {
      try {
        const a = await actor(req),
          destinationId = idOf(req.params.destinationId);
        const chatId = String(req.body?.chatId ?? "").trim(),
          enabled = req.body?.enabled;
        if (!destinationId || !recipientPattern.test(chatId) || typeof enabled !== "boolean") {
          return res.status(400).json({ message: "Enter a valid linked WhatsApp group or number." });
        }
        const owned = await pool.query("SELECT 1 FROM locations WHERE company_id=$1 AND id=$2", [
          a.companyId,
          destinationId,
        ]);
        if (!owned.rowCount) return res.status(404).json({ message: "Destination not found for this company." });
        await pool.query(
          "INSERT INTO stock_transfer_order_destination_recipients(company_id,destination_location_id,chat_id,enabled,updated_by)" +
            " VALUES($1,$2,$3,$4,$5) ON CONFLICT(company_id,destination_location_id) DO UPDATE SET " +
            "chat_id=EXCLUDED.chat_id,enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()",
          [a.companyId, destinationId, chatId, enabled, String(a.userId)]
        );
        return res.json({ ok: true });
      } catch (e) {
        return errorResponse(res, e);
      }
    }
  );

  app.get("/api/stock-transfer-order/wa-approval/eligible", requireAuth, senders, async (req, res) => {
    try {
      const a = await actor(req),
        dest = idOf(req.query.destinationId);
      if (!dest) return res.status(400).json({ message: "Choose a destination." });
      const result = await pool.query(
        'SELECT t.id AS "transferId",v.voucher_number AS "voucherNumber",d.name AS "destinationName",' +
          'COUNT(r.id)::int AS "pendingRevisions", COALESCE(bool_or(bi.id IS NOT NULL),false) AS "reserved" ' +
          "FROM stock_transfer_vouchers t JOIN vouchers v ON v.id=t.voucher_id " +
          "JOIN locations d ON d.id=t.destination_location_id AND d.company_id=v.company_id " +
          "JOIN stock_transfer_revisions r ON r.transfer_id=t.id AND r.status='pending' " +
          "LEFT JOIN stock_transfer_order_approval_batch_items bi ON bi.transfer_id=t.id " +
          "AND bi.company_id=v.company_id AND bi.reservation_active=true " +
          "WHERE v.company_id=$1 AND t.destination_location_id=$2 AND t.workflow_origin='stock_transfer_order' " +
          "AND v.deleted_at IS NULL AND v.voucher_type='Stock Transfer' " +
          "GROUP BY t.id,v.voucher_number,d.name ORDER BY v.voucher_number DESC LIMIT 100",
        [a.companyId, dest]
      );
      return res.json({ orders: result.rows });
    } catch (e) {
      return errorResponse(res, e);
    }
  });

  // Legacy orders predate the server-owned workflow marker. Only an Admin,
  // Owner or Developer may explicitly classify a historically labelled order.
  // No inventory, quantities, vouchers or revision statuses are updated.
  app.get("/api/stock-transfer-order/wa-approval/legacy", requireAuth, admins, async (req, res) => {
    try {
      const a = await actor(req),
        dest = idOf(req.query.destinationId);
      if (!dest) return res.status(400).json({ message: "Choose a destination." });
      const result = await pool.query(
        'SELECT t.id AS "transferId",v.voucher_number AS "voucherNumber",' +
          'COUNT(DISTINCT r.id)::int AS "pendingRevisions" ' +
          "FROM stock_transfer_vouchers t JOIN vouchers v ON v.id=t.voucher_id " +
          "JOIN stock_transfer_revisions r ON r.transfer_id=t.id AND r.status='pending' " +
          "WHERE v.company_id=$1 AND t.destination_location_id=$2 " +
          "AND t.workflow_origin='stock_transfer' AND v.deleted_at IS NULL " +
          "AND v.voucher_type='Stock Transfer' " +
          "AND (v.description LIKE 'Stock Transfer Order - %' OR t.notes LIKE 'Stock Transfer Order - %') " +
          "GROUP BY t.id,v.voucher_number ORDER BY v.voucher_number DESC LIMIT 100",
        [a.companyId, dest]
      );
      return res.json({ orders: result.rows });
    } catch (e) {
      return errorResponse(res, e);
    }
  });

  app.post(
    "/api/stock-transfer-order/wa-approval/enroll-legacy",
    requireAuth,
    admins,
    validateRequest(enrollLegacyInput),
    async (req, res) => {
      try {
        const a = await actor(req),
          dest = idOf(req.body?.destinationLocationId);
        const ids: unknown = req.body?.transferIds;
        if (
          !dest ||
          req.body?.acknowledge !== true ||
          !Array.isArray(ids) ||
          ids.length < 1 ||
          ids.length > 100 ||
          new Set(ids).size !== ids.length ||
          ids.some((id) => !Number.isSafeInteger(id) || id <= 0)
        ) {
          return res
            .status(400)
            .json({ message: "Explicitly select and confirm eligible historical Stock Transfer Orders." });
        }
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const selected = await client.query(
            "SELECT t.id FROM stock_transfer_vouchers t JOIN vouchers v ON v.id=t.voucher_id " +
              "WHERE v.company_id=$1 AND t.destination_location_id=$2 AND t.id=ANY($3::int[]) " +
              "AND EXISTS (SELECT 1 FROM stock_transfer_revisions r WHERE r.transfer_id=t.id AND r.status='pending') " +
              "AND t.workflow_origin='stock_transfer' AND v.deleted_at IS NULL " +
              "AND v.voucher_type='Stock Transfer' " +
              "AND (v.description LIKE 'Stock Transfer Order - %' OR t.notes LIKE 'Stock Transfer Order - %') " +
              "ORDER BY t.id FOR UPDATE OF t",
            [a.companyId, dest, ids]
          );
          if (selected.rowCount !== ids.length) {
            await client.query("ROLLBACK");
            return res
              .status(409)
              .json({ message: "Some selected historical transfers cannot be confirmed as order-view documents." });
          }
          await client.query(
            "UPDATE stock_transfer_vouchers SET workflow_origin='stock_transfer_order' " +
              "WHERE id=ANY($1::int[]) AND workflow_origin='stock_transfer'",
            [ids]
          );
          await client.query("COMMIT");
          logger.info("[STO WA] Historical order origin explicitly enrolled", {
            companyId: a.companyId,
            actorId: a.userId,
            count: ids.length,
          });
          return res.json({ ok: true, enrolled: ids.length });
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        } finally {
          client.release();
        }
      } catch (e) {
        return errorResponse(res, e);
      }
    }
  );
}
