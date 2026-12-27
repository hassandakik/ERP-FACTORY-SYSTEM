// Extracted from ./remove.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";

import { customerOrders } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";

import { getFactoryAccessState } from "../../../../lib/factoryAccessControl";

import { canEmptyFactoryLoadingContainer } from "@shared/factoryPermissionCatalog";
import { validateRequest, validatedInput } from "../../../../lib/validateRequest";
import { emptyContainerInput } from "../../../../services/factory/customer-orders/bale-scanning/emptyContainerInput";
import { emptyOrderBales } from "../../../../services/factory/customer-orders/bale-scanning/emptyOrderBales";

export function registerOrderEmptyBalesRoute(app: Express) {
  // POST /api/factory/customer-orders/:id/bales/empty — return every scanned bale to stock
  // without cancelling the loading order, so the loader can start the container again from zero.
  app.post(
    "/api/factory/customer-orders/:id/bales/empty",
    requireAuth,
    validateRequest(emptyContainerInput),
    async (req: Request, res: Response) => {
      try {
        // Resolve the live company membership; a stale pinned factory id
        // cannot widen this per-company destructive-action grant.
        const access = await getFactoryAccessState(req);
        if (
          !access ||
          !canEmptyFactoryLoadingContainer({
            role: access.role,
            hasFactoryAccess: access.hasFactoryAccess,
            pageKeys: access.pageKeys,
            hiddenCostFields: access.hiddenTabs,
          })
        ) {
          return res.status(403).json({ message: "You do not have permission to empty this container" });
        }
        const companyId = access.companyId;

        const orderId = validatedInput(req, emptyContainerInput).params.id;

        const [order] = await db
          .select()
          .from(customerOrders)
          .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
        if (!order) return res.status(404).json({ message: "Order not found" });

        if (!["DRAFT", "LOADING"].includes(order.status)) {
          return res.status(400).json({
            message: "Can only empty a container while the loading order is in DRAFT or LOADING",
          });
        }

        const userId = req.user?.id ? String(req.user.id) : null;
        const username = req.user?.username || null;

        const removedCount = await emptyOrderBales({ companyId, orderId, order, userId, username });

        const [updatedOrder] = await db
          .select({
            status: customerOrders.status,
            totalQtyBales: customerOrders.totalQtyBales,
            totalWeightKg: sql<string>`COALESCE(
            (SELECT SUM(cob.weight) FROM customer_order_bales cob WHERE cob.order_id = ${sql.raw("customer_orders.id")}),
            0
          )::text`,
          })
          .from(customerOrders)
          .where(eq(customerOrders.id, orderId));
        res.json({
          message: removedCount === 0 ? "Container is already empty" : "Container emptied and bales returned to stock",
          removed: removedCount,
          orderId,
          status: updatedOrder?.status,
          totalQtyBales: updatedOrder?.totalQtyBales,
          totalWeightKg: updatedOrder?.totalWeightKg ?? "0",
        });
      } catch (error: unknown) {
        logger.error("Error emptying loading container:", { error });
        sendHttpError(res, error);
      }
    }
  );
}
