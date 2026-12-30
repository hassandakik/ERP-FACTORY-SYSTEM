import { db } from "../../db";
import { sql } from "drizzle-orm";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireNonPOS } from "../../auth";
import { requireActionAccess } from "../../lib/permissionMiddleware";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import {
  approveImmutableStockTransferRevision,
  createImmutableStockTransferRevision,
  rejectImmutableStockTransferRevision,
  resolveTransferIdByVoucher,
} from "../../services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle";
import {
  captureStockTransferRevisionReviewTx,
  captureStockTransferRevisionTx,
} from "../../services/inventory/stockTransferWorkflowCapture";
import {
  userId,
  sendError,
  revisionItemsForAudit,
  queueRevisedTransferWhatsApp,
  auditRevision,
} from "./immutableStockTransferRevisionRoutesHelpers";
import {
  revisionSchema,
  rejectionSchema,
  createRevisionInput,
  approveRevisionInput,
  rejectRevisionInput,
  setRevisionOptionalInput,
  deleteRevisionInput,
} from "./immutableStockTransferRevisionRoutesParts";
import { sendAuthorizedRevisionHistory } from "./sendAuthorizedRevisionHistory";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerImmutableStockTransferRevisionRoutes(app: Express) {
  // The general approval service combines all pending submissions. A direct
  // draft edit must never approve or supersede someone else's changes.
  const draftInput = {
    ...createRevisionInput,
    body: createRevisionInput.body.omit({ optional: true }).extend({
      voucherId: z.number().int().positive(),
      chargeRevision: z.number().int().positive(),
      destinationLocationId: z.number().int().positive(),
      voucherDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
  };
  app.post(
    "/api/stock-transfers/:transferId/draft-revisions",
    requireAuth,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    validateRequest(draftInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { params: { transferId }, body: parsed } = validatedInput(req, draftInput);
        const actorId = userId(req);
        if (!actorId) return res.status(401).json({ message: "User session is required" });
        const result = await db.transaction(async (tx) => {
          const locked = await tx.execute(sql`
            SELECT s.id FROM stock_transfer_vouchers s JOIN vouchers v ON v.id = s.voucher_id
            WHERE s.id = ${transferId} AND v.id = ${parsed.voucherId} AND v.company_id = ${companyId}
              AND v.optional IS TRUE AND v.deleted_at IS NULL AND s.inventory_applied IS FALSE
              AND s.charge_voucher_id IS NULL AND s.charge_posting IS NULL
              AND s.charge_lifecycle->>'status' = 'draft'
              AND s.charge_lifecycle->>'revision' = ${String(parsed.chargeRevision)}
              AND s.destination_location_id = ${parsed.destinationLocationId}
              AND v.voucher_date = ${parsed.voucherDate}::date
            FOR UPDATE OF s, v
          `);
          if (!locked.rows.length) {
            throw Object.assign(new Error("Draft changed. Reload the transfer before revising it."), {
              code: "STOCK_TRANSFER_REVISION_STALE",
            });
          }
          const pending = await tx.execute(sql`
            SELECT id FROM stock_transfer_revisions WHERE transfer_id = ${transferId} AND status = 'pending'
            LIMIT 1 FOR UPDATE
          `);
          if (pending.rows.length) {
            throw Object.assign(new Error("Review pending revisions before editing this draft."), {
              code: "STOCK_TRANSFER_REVISION_STATUS",
            });
          }
          const created = await createImmutableStockTransferRevision(
            {
              companyId,
              transferId,
              userId: actorId,
              note: parsed.note,
              pending: true,
              sourceLocationIdLimit: null,
              items: parsed.items.map((item) => ({
                stockItemId: item.stockItemId,
                stockItemName: item.stockItemName,
                sourceLocationId: item.sourceLocationId,
                sourceLocationName: item.sourceLocationName,
                originalQuantity: item.originalQuantity,
                newQuantity: item.newQuantity,
              })),
            },
            async (tx, written) => {
              // Factory LAN server: the revision is recorded for the cloud in this transaction.
              await captureStockTransferRevisionTx(req, tx, written, {
                note: parsed.note ?? null,
                pending: true,
                sourceLocationIdLimit: null,
                items: parsed.items.map((item) => ({
                  stockItemId: item.stockItemId,
                  stockItemName: item.stockItemName,
                  sourceLocationId: item.sourceLocationId,
                  sourceLocationName: item.sourceLocationName ?? null,
                  originalQuantity: item.originalQuantity,
                  newQuantity: item.newQuantity,
                })),
              });
              await auditRevision(
                req,
                companyId,
                written.revisionId,
                `transfer-${written.transferId}-revision-${written.revisionNumber}`,
                "create",
                {
                  revisionNumber: { new: written.revisionNumber },
                  status: { new: written.status },
                  note: { new: parsed.note?.trim() || null },
                  itemCount: { new: written.itemCount },
                  route: {
                    new: `${written.sourceLocationName} -> ${written.destinationLocationName}`,
                  },
                  items: { new: revisionItemsForAudit(written.items) },
                },
                tx
              );
            },
            tx
          );
          const revisionId = created.revisionId;
          return approveImmutableStockTransferRevision(
            companyId, revisionId, actorId,
            async (tx, written) => {
              await captureStockTransferRevisionReviewTx(req, tx, written, "approve", null);
              await auditRevision(
                req,
                companyId,
                revisionId,
                `transfer-${written.transferId}-revision-${written.revisionNumber}`,
                "approve",
                {
                  revisionNumber: { new: written.revisionNumber },
                  // A repeated approval is a no-op and never reaches this audit.
                  status: { old: "pending", new: "approved" },
                  changedItemCount: { new: written.changedItemCount },
                  appliedRevisionCount: { new: written.appliedRevisionCount ?? 1 },
                  totalAmount: { new: written.totalAmount },
                  items: { new: written.items },
                },
                tx
              );
            },
            tx
          );
        });
        return res.status(201).json({ success: true, ...result });
      } catch (error) {
        return sendError(res, error, "Save draft revision");
      }
    }
  );

  app.post(
    "/api/stock-transfers/:transferId/revisions",
    requireAuth,
    validateRequest(createRevisionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { transferId } = validatedInput(req, createRevisionInput).params;
        const actorId = userId(req);
        if (!actorId) return res.status(401).json({ message: "User session is required" });

        const parsed = revisionSchema.parse(req.body);
        const role = req.user?.role ?? req.session.currentRole;
        if (hasRolePermission(role, "pos.terminal") && parsed.optional !== true) {
          return res.status(403).json({ message: "POS users may only submit revisions for admin review" });
        }
        const assignedLocationId = hasRolePermission(role, "pos.terminal")
          ? Number(req.user?.assignedLocationId ?? req.session.currentLocationId ?? 0) || null
          : null;
        if (hasRolePermission(role, "pos.terminal") && !assignedLocationId) {
          return res.status(403).json({ message: "POS user has no assigned source location" });
        }

        const result = await createImmutableStockTransferRevision(
          {
            companyId,
            transferId,
            userId: actorId,
            note: parsed.note,
            pending: parsed.optional,
            sourceLocationIdLimit: assignedLocationId,
            items: parsed.items.map((item) => ({
              stockItemId: item.stockItemId,
              stockItemName: item.stockItemName,
              sourceLocationId: item.sourceLocationId,
              sourceLocationName: item.sourceLocationName,
              originalQuantity: item.originalQuantity,
              newQuantity: item.newQuantity,
            })),
          },
          async (tx, written) => {
            // Factory LAN server: the revision is recorded for the cloud in this transaction.
            await captureStockTransferRevisionTx(req, tx, written, {
              note: parsed.note ?? null,
              pending: parsed.optional,
              sourceLocationIdLimit: assignedLocationId,
              items: parsed.items.map((item) => ({
                stockItemId: item.stockItemId,
                stockItemName: item.stockItemName,
                sourceLocationId: item.sourceLocationId,
                sourceLocationName: item.sourceLocationName ?? null,
                originalQuantity: item.originalQuantity,
                newQuantity: item.newQuantity,
              })),
            });
            await auditRevision(
              req,
              companyId,
              written.revisionId,
              `transfer-${written.transferId}-revision-${written.revisionNumber}`,
              "create",
              {
                revisionNumber: { new: written.revisionNumber },
                status: { new: written.status },
                note: { new: parsed.note?.trim() || null },
                itemCount: { new: written.itemCount },
                route: {
                  new: `${written.sourceLocationName} -> ${written.destinationLocationName}`,
                },
                items: { new: revisionItemsForAudit(written.items) },
              },
              tx
            );
          }
        );

        queueRevisedTransferWhatsApp(result);

        return res.status(201).json({
          id: result.revisionId,
          transferId: result.transferId,
          revisionNumber: result.revisionNumber,
          status: result.status,
          optional: result.optional,
          sourceLocationName: result.sourceLocationName,
          destinationLocationName: result.destinationLocationName,
          items: result.items,
        });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return res.status(400).json({ message: "Invalid revision data", errors: error.issues });
        }
        return sendError(res, error, "Create");
      }
    }
  );

  app.get("/api/stock-transfers/by-voucher/:voucherId/revisions", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const voucherId = Number(req.params.voucherId);
      if (!Number.isInteger(voucherId) || voucherId <= 0) {
        return res.status(400).json({ message: "Voucher ID is required" });
      }
      const transferId = await resolveTransferIdByVoucher(companyId, voucherId);
      if (!transferId) return res.json([]);
      return sendAuthorizedRevisionHistory(req, res, companyId, transferId);
    } catch (error) {
      return sendError(res, error, "Read");
    }
  });

  app.get("/api/stock-transfers/:transferId/revisions", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const transferId = Number(req.params.transferId);
      if (!Number.isInteger(transferId) || transferId <= 0) {
        return res.status(400).json({ message: "Transfer ID is required" });
      }
      return sendAuthorizedRevisionHistory(req, res, companyId, transferId);
    } catch (error) {
      return sendError(res, error, "Read");
    }
  });

  app.post(
    "/api/stock-transfer-revisions/:id/approve",
    requireAuth,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    validateRequest(approveRevisionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const revisionId = validatedInput(req, approveRevisionInput).params.id;
        const actorId = userId(req);
        if (!actorId) return res.status(401).json({ message: "User session is required" });

        const result = await approveImmutableStockTransferRevision(
          companyId,
          revisionId,
          actorId,
          async (tx, written) => {
            await captureStockTransferRevisionReviewTx(req, tx, written, "approve", null);
            await auditRevision(
              req,
              companyId,
              revisionId,
              `transfer-${written.transferId}-revision-${written.revisionNumber}`,
              "approve",
              {
                revisionNumber: { new: written.revisionNumber },
                // A repeated approval is a no-op and never reaches this audit.
                status: { old: "pending", new: "approved" },
                changedItemCount: { new: written.changedItemCount },
                appliedRevisionCount: { new: written.appliedRevisionCount ?? 1 },
                totalAmount: { new: written.totalAmount },
                items: { new: written.items },
              },
              tx
            );
          }
        );
        return res.json({ success: true, ...result });
      } catch (error) {
        return sendError(res, error, "Approve");
      }
    }
  );

  app.post(
    "/api/stock-transfer-revisions/:id/reject",
    requireAuth,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    validateRequest(rejectRevisionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const revisionId = validatedInput(req, rejectRevisionInput).params.id;
        const actorId = userId(req);
        if (!actorId) return res.status(401).json({ message: "User session is required" });
        const parsed = rejectionSchema.parse(req.body ?? {});

        const result = await rejectImmutableStockTransferRevision(
          companyId,
          revisionId,
          actorId,
          parsed.reason,
          async (tx, written) => {
            await captureStockTransferRevisionReviewTx(req, tx, written, "reject", parsed.reason ?? null);
            await auditRevision(
              req,
              companyId,
              revisionId,
              `transfer-${written.transferId}-revision-${written.revisionNumber}`,
              "update",
              {
                revisionNumber: { new: written.revisionNumber },
                status:
                  written.transition === "no-op"
                    ? { old: "rejected", new: "rejected" }
                    : { old: "pending", new: "rejected" },
                reason: { new: written.transition === "no-op" ? null : parsed.reason || null },
                items: { new: written.items },
              },
              tx
            );
          }
        );
        return res.json({ success: true, ...result });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return res.status(400).json({ message: "Invalid rejection data", errors: error.issues });
        }
        return sendError(res, error, "Reject");
      }
    }
  );

  app.patch(
    "/api/stock-transfer-revisions/:id/optional",
    requireAuth,
    requireNonPOS,
    validateRequest(setRevisionOptionalInput),
    (_req, res) => {
      return res.status(409).json({
        message: "Revision status is immutable. Approve or reject the pending revision instead.",
        code: "STOCK_TRANSFER_REVISION_IMMUTABLE",
      });
    }
  );

  app.delete(
    "/api/stock-transfer-revisions/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(deleteRevisionInput),
    (_req, res) => {
      return res.status(409).json({
        message: "Revision history is immutable and cannot be deleted.",
        code: "STOCK_TRANSFER_REVISION_IMMUTABLE",
      });
    }
  );
}
