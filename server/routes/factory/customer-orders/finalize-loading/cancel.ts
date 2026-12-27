/**
 * orderFinalizeLoadingRoutes: OrderCancel endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { getClientDate } from "../../../../lib/dateUtils";
import { reserveRestoredBalesTx } from "../../../../services/factory/customer-orders/reserveRestoredBales";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { logAudit } from "../../../../services/helpers/auditHelpers";
import { customerOrders, factoryDaybookEntries } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { validateRequest, validatedInput } from "../../../../lib/validateRequest";
import { getSessionUserId } from "../../../../lib/requestContext";
import { orderAnswer } from "../bookingInfo";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import {
  cancelOrderInput,
  cancelCustomerOrderTx,
  ORDER_CANCEL_CONFLICT,
  restoreLoadingInput,
  getOrderIdentifier,
} from "../../../../services/factory/customer-orders/finalize-loading/cancelCustomerOrder";

export function registerOrderCancelRoutes(app: Express) {
  app.post(
    "/api/factory/customer-orders/:id/cancel",
    requireAuth,
    validateRequest(cancelOrderInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const orderId = validatedInput(req, cancelOrderInput).params.id;

        const [order] = await db
          .select()
          .from(customerOrders)
          .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
        if (!order) return res.status(404).json({ message: "Order not found" });

        if (order.proformaIdUsed && ["PENDING_VERIFICATION", "VERIFIED", "FINALIZED"].includes(order.status)) {
          return res.status(400).json({
            message:
              "V5 containers at or beyond PENDING_VERIFICATION cannot be cancelled. Contact admin for a reversal workflow.",
          });
        }

        if (!["DRAFT", "LOADING"].includes(order.status)) {
          return res.status(400).json({ message: "Only DRAFT or LOADING orders can be cancelled" });
        }

        const userId = getSessionUserId(req);
        const updated = await db.transaction((tx) =>
          cancelCustomerOrderTx(tx, order, req.body?.txDate || getClientDate(req), {
            userId,
            username: req.session.username || userId,
          })
        );

        return res.json(orderAnswer(req.session, updated));
      } catch (error: unknown) {
        const message = getErrorMessage(error);
        if (message === ORDER_CANCEL_CONFLICT) {
          return res.status(409).json({ message: "Only DRAFT or LOADING orders can be cancelled" });
        }
        logger.error("Error cancelling order:", { error });
        return res.status(500).json({ message });
      }
    }
  );

  // Restore a recently-cancelled LOADING order back to LOADING status
  app.post(
    "/api/factory/customer-orders/:id/restore-loading",
    requireAuth,
    validateRequest(restoreLoadingInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const orderId = validatedInput(req, restoreLoadingInput).params.id;

        const [order] = await db
          .select()
          .from(customerOrders)
          .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
        if (!order) return res.status(404).json({ message: "Order not found" });
        if (order.status !== "CANCELLED")
          return res.status(400).json({ message: "Only CANCELLED orders can be restored" });
        if (!order.loadingStartedAt) return res.status(400).json({ message: "This order was not a loading order" });

        // Phase 21 (B): the restore and its audit commit together (it ran
        // statement by statement with an after-commit, non-fatal audit).
        const restored = await db.transaction(async (tx) => {
          if (!order.proformaIdUsed) await reserveRestoredBalesTx(tx, orderId);

          const [restoredOrder] = await tx
            .update(customerOrders)
            .set({ status: "LOADING", updatedAt: new Date() })
            .where(eq(customerOrders.id, orderId))
            .returning();

          await tx
            .delete(factoryDaybookEntries)
            .where(
              and(
                eq(factoryDaybookEntries.companyId, companyId),
                eq(factoryDaybookEntries.txType, "ORDER_CANCELLED"),
                eq(factoryDaybookEntries.referenceId, orderId)
              )
            );

          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || getSessionUserId(req),
              companyId,
              action: "update",
              tableName: "factory_customer_orders",
              recordId: orderId,
              recordIdentifier: getOrderIdentifier(order, orderId),
              changes: { status: { old: "CANCELLED", new: "LOADING" } },
            },
            tx
          );
          return restoredOrder;
        });

        return res.json(orderAnswer(req.session, restored));
      } catch (error: unknown) {
        logger.error("Error restoring loading order:", { error });
        return sendHttpError(res, error);
      }
    }
  );

  // ───────────────────────────────────────────────
  // CONTAINER LOADING WORKFLOW
  // ───────────────────────────────────────────────
}
