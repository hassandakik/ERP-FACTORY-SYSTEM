// Extracted from ./remove.ts to keep that module under the source-size cap.
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { resultRows } from "../../../../lib/queryResult";
import { db, type DbTransaction } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { recalculateOrderTotals } from "../../../../services/factory/helpers/factoryRecordHelpers";
import { acquireProformaCapacityTransactionLock } from "../../../../services/factory/customer-orders/proformaCapacityConcurrency";
import { reversePriorityAllocationForDeletedBaleTx } from "../../../../services/factory/customer-orders/priority-auto-allocation/priorityAutoAllocation";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import {
  customerOrderBaleRemovals,
  customerOrderBales,
  customerOrderCharges,
  customerOrderLines,
  customerOrders,
  factoryBales,
} from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { FactoryInvoiceRateRefusalError } from "../../../../services/accounting/perpetualInventory/factoryInvoice";
import {
  lockCustomerOrderTx,
  syncOrderTotalsTx,
} from "../../../../services/factory/customer-orders/shared/orderChargeLedger";
import { closedPeriodErrorResponse } from "../../../../lib/closedPeriodError";
import {
  hasLiveFinancialTripTx,
  isPostedDispatchBaleTx,
} from "../../../../services/factory/dispatchTripFinancialGuards";
import { DispatchReconciliationRefusal } from "./registerOrderEmptyBalesRoute";
import { z } from "zod";
import {
  emptyBody,
  positiveIntParam,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../../lib/validateRequest";
import { orderAnswer } from "../bookingInfo";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

// source=dispatch-reconciliation is still read so the handler can answer its
// USE_ATOMIC_DISPATCH_RECONCILIATION refusal.
const removeOrderBaleInput = {
  params: z.strictObject({ id: positiveIntParam, baleId: positiveIntParam }),
  query: z.strictObject({ source: z.string().optional() }),
  body: emptyBody,
} satisfies RequestSchemas;

/** A bale scanned into any active truck leaves the loading through its dispatch trip, never from here. */
async function assertNotScannedOnTripTx(tx: DbTransaction, baleId: number, companyId: number, orderId: number) {
  const scanned = resultRows(
    await tx.execute(sql`
            SELECT 1
              FROM factory_loading_dispatch_scans s
              JOIN factory_loading_dispatches d
                ON d.id = s.dispatch_id AND d.company_id = s.company_id AND d.order_id = s.order_id
             WHERE s.company_id = ${companyId} AND s.order_id = ${orderId}
               AND s.bale_id = ${baleId} AND s.removed_at IS NULL
               AND d.status <> 'CANCELLED'
             LIMIT 1
          `)
  );
  if (scanned.length > 0) {
    throw new DispatchReconciliationRefusal(
      409,
      "This item is scanned on a dispatch trip. Remove the scan through Dispatch Management first."
    );
  }
}

export function registerOrderBaleDeleteRoute(app: Express) {
  app.delete(
    "/api/factory/customer-orders/:id/bales/:baleId",
    requireAuth,
    validateRequest(removeOrderBaleInput),
    async (req: Request, res: Response) => {
      try {
        const reconciliation = req.query.source === "dispatch-reconciliation";
        // Phase 7 supersedes the old per-bale loop. This path has no approval
        // fingerprint and can leave the order partially reconciled; refuse it.
        // All shortages now use the atomic order-wide POST/remove-unshipped API.
        if (reconciliation) {
          return res.status(409).json({
            code: "USE_ATOMIC_DISPATCH_RECONCILIATION",
            message:
              "Use Compare All Trips → approve a batch of unshipped bales with a reason. Individual dispatch-reconciliation deletes are disabled.",
          });
        }
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { id: orderId, baleId } = validatedInput(req, removeOrderBaleInput).params;

        const [order] = await db
          .select()
          .from(customerOrders)
          .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
        if (!order) return res.status(404).json({ message: "Order not found" });
        if (!["DRAFT", "LOADING", "PENDING_VERIFICATION", "VERIFIED", "FINALIZED"].includes(order.status))
          return res.status(400).json({ message: "Can only remove bales from orders that are not yet cancelled" });

        const updatedPayload = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${companyId})`);
          if (order.proformaIdUsed) {
            await acquireProformaCapacityTransactionLock(tx, {
              companyId,
              proformaId: order.proformaIdUsed,
            });
          }

          // Serialize with trip financial posting and physical scanner updates.
          // Posted trips lock their own shipped bales, not every unshipped item
          // still waiting in the parent loading.
          await lockCustomerOrderTx(tx, companyId, orderId);
          const postedTrips = await hasLiveFinancialTripTx(tx, companyId, orderId);
          if (postedTrips) {
            const [currentOrder] = await tx
              .select({ status: customerOrders.status, invoiceNumber: customerOrders.invoiceNumber })
              .from(customerOrders)
              .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
            requireDraftOrder(currentOrder);
          }
          const [orderBale] = await tx
            .select()
            .from(customerOrderBales)
            .where(and(eq(customerOrderBales.orderId, orderId), eq(customerOrderBales.id, baleId)));

          // A shipped/financially posted physical bale must NEVER be returned
          // to stock, even through a normal (non-reconciliation) remove action.
          if (orderBale && (await isPostedDispatchBaleTx(tx, companyId, orderId, orderBale.baleId))) {
            throw new DispatchReconciliationRefusal(
              409,
              "This bale belongs to a financially posted truck. Reverse that trip before removing it."
            );
          }
          if (postedTrips && !orderBale) {
            throw new DispatchReconciliationRefusal(
              409,
              "This item is no longer in the loading. Refresh and try again."
            );
          }

          // A bale physically scanned into ANY active truck cannot be released
          // from the parent loading, whether or not that truck has posted yet.
          // Use the dedicated dispatch workflow to correct its scans instead.
          if (orderBale) {
            await assertNotScannedOnTripTx(tx, orderBale.baleId, companyId, orderId);
          }

          let baleDetails: typeof factoryBales.$inferSelect | undefined;
          if (orderBale) {
            const [found] = await tx
              .select()
              .from(factoryBales)
              .where(and(eq(factoryBales.id, orderBale.baleId), eq(factoryBales.companyId, companyId)))
              .for("update");
            baleDetails = found;
          }
          const validateTripOwnership = () => {
            if (
              postedTrips &&
              orderBale &&
              (!baleDetails || !["IN_STOCK", "RESERVED_FOR_ORDER"].includes(baleDetails.status))
            ) {
              throw new DispatchReconciliationRefusal(
                409,
                "This unshipped item's stock ownership has changed. Refresh and inspect its dispatch history."
              );
            }
          };
          validateTripOwnership();

          await tx
            .delete(customerOrderBales)
            .where(and(eq(customerOrderBales.orderId, orderId), eq(customerOrderBales.id, baleId)));

          const removeBale = async () => {
            if (orderBale && baleDetails) {
              await tx
                .update(factoryBales)
                .set({ status: "IN_STOCK", updatedAt: new Date() })
                .where(eq(factoryBales.id, orderBale.baleId));

              const userId = req.user?.id ? String(req.user.id) : null;
              const username = req.user?.username || null;
              await tx.insert(customerOrderBaleRemovals).values({
                orderId,
                baleId: orderBale.baleId,
                referenceNumber: baleDetails.referenceNumber,
                articleCode: baleDetails.articleCode || null,
                productName: baleDetails.productName || null,
                weightKg: baleDetails.weightKg,
                removedByUserId: userId,
                removedByUsername: username,
              });
            } else if (orderBale) {
              await tx
                .update(factoryBales)
                .set({ status: "IN_STOCK", updatedAt: new Date() })
                .where(eq(factoryBales.id, orderBale.baleId));
            }

            await recalculateOrderTotals(tx, orderId);
            // Existing posted trips already own their immutable receivables and
            // vouchers. Recompute only the still-open loading; never run the legacy
            // full-invoice sync against a partially posted dispatch order.
            if (!postedTrips) {
              await syncOrderTotalsTx(tx, companyId, orderId);
            }
            if (orderBale) {
              await reversePriorityAllocationForDeletedBaleTx(tx, {
                companyId,
                baleId: orderBale.baleId,
                detachedOrderId: orderId,
                actor: getActor(req),
                actorId: req.session.userId == null ? null : String(req.session.userId),
                reason: "Bale removed from loading",
              });
            }
          };
          await removeBale();

          const [updatedOrder] = await tx.select().from(customerOrders).where(eq(customerOrders.id, orderId));
          const updatedBales = await tx
            .select()
            .from(customerOrderBales)
            .where(eq(customerOrderBales.orderId, orderId));
          const updatedLines = await tx
            .select()
            .from(customerOrderLines)
            .where(eq(customerOrderLines.orderId, orderId));
          const updatedCharges = await tx
            .select()
            .from(customerOrderCharges)
            .where(eq(customerOrderCharges.orderId, orderId));

          return { ...updatedOrder, bales: updatedBales, lines: updatedLines, charges: updatedCharges };
        });

        res.json(orderAnswer(req.session, updatedPayload));
      } catch (error: unknown) {
        if (error instanceof DispatchReconciliationRefusal) {
          return res.status(error.statusCode).json({ message: error.message });
        }
        if (error instanceof FactoryInvoiceRateRefusalError) return res.status(409).json(error.body);
        const closed = closedPeriodErrorResponse(error);
        if (closed) return res.status(closed.status).json(closed.body);
        logger.error("Error removing bale from order:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}

function requireDraftOrder(currentOrder: { status: string; invoiceNumber: string | null }) {
  if (!currentOrder || !["DRAFT", "LOADING"].includes(currentOrder.status) || currentOrder.invoiceNumber) {
    throw new DispatchReconciliationRefusal(
      409,
      "This loading has posted trips and is no longer open. Use the approved dispatch reconciliation workflow."
    );
  }
}

function getActor(req: Request) {
  return String(req.session.username || req.session.userId || "unknown");
}
