/**
 * baleScanningRoutes: OrderBaleSwap endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { parseId } from "../../../../lib/parseId";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";

import { factoryBales, customerOrders, customerOrderBales, customers } from "@shared/schema";
import { eq, and, sql, ilike } from "drizzle-orm";
import { FactoryInvoiceRateRefusalError } from "../../../../services/accounting/perpetualInventory/factoryInvoice";

import { closedPeriodErrorResponse } from "../../../../lib/closedPeriodError";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { swapOrderBales } from "../../../../services/factory/customer-orders/bale-scanning/swapOrderBales";

// The barcode lookup screen sends both reference numbers; the handler keeps its
// own required and same-bale checks.
const swapInput = {
  query: emptyQuery,
  body: z.strictObject({ currentBaleRef: z.string().optional(), replacementBaleRef: z.string().optional() }),
} satisfies RequestSchemas;

export function registerOrderBaleSwapRoutes(app: Express) {
  // GET /api/factory/bales/:id/order-info — get the order a bale is allocated to (for the confirmation dialog)
  app.get("/api/factory/bales/:id/order-info", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const baleId = parseId(req.params.id);
      if (baleId === null) return res.status(400).json({ message: "Invalid bale id" });

      const [orderBale] = await db.select().from(customerOrderBales).where(eq(customerOrderBales.baleId, baleId));
      if (!orderBale) return res.json(null);

      const [order] = await db
        .select({
          id: customerOrders.id,
          status: customerOrders.status,
          invoiceNumber: customerOrders.invoiceNumber,
          grandTotal: customerOrders.grandTotal,
          customerName: customers.legalName,
          orderDate: customerOrders.orderDate,
          containerNumber: customerOrders.containerNumber,
          totalQtyBales: customerOrders.totalQtyBales,
        })
        .from(customerOrders)
        .leftJoin(customers, eq(customers.id, customerOrders.customerId))
        .where(and(eq(customerOrders.id, orderBale.orderId), eq(customerOrders.companyId, companyId)));

      if (!order) return res.json(null);

      // Count remaining bales so the frontend can warn if this is the last one
      const baleCount = await db
        .select({ count: sql<number>`count(*)` })
        .from(customerOrderBales)
        .where(eq(customerOrderBales.orderId, order.id));
      const remainingCount = Number(baleCount[0]?.count ?? 0);

      res.json({ ...order, totalBalesInOrder: remainingCount });
    } catch (error: unknown) {
      logger.error("Error fetching bale order info:", { error: error });
      sendHttpError(res, error);
    }
  });

  // POST /api/factory/bales/swap — swap a loaded bale (SOLD/RESERVED) with an IN_STOCK bale by reference number
  // The current bale is returned to stock; the replacement bale takes its place in the order.
  app.post("/api/factory/bales/swap", requireAuth, validateRequest(swapInput), async (req: Request, res: Response) => {
    try {
      const resolveCompanyId = () => resolveActiveCompanyId(req);
      const companyId = resolveCompanyId();
      if (!companyId) return sendNoCompanySelected(res);
      const { currentBaleRef, replacementBaleRef } = req.body;
      const hasBothBaleRefReplacement = () => !currentBaleRef || !replacementBaleRef;
      if (hasBothBaleRefReplacement()) {
        return res.status(400).json({ message: "Both currentBaleRef and replacementBaleRef are required" });
      }
      if (currentBaleRef.trim().toUpperCase() === replacementBaleRef.trim().toUpperCase()) {
        return res.status(400).json({ message: "Replacement bale must be different from the current bale" });
      }
      const resolveUserId = () => (req.user?.id ? String(req.user.id) : null);
      const userId = resolveUserId();
      const username = req.user?.username || null;
      // 1. Find current bale
      const [currentBale] = await db
        .select()
        .from(factoryBales)
        .where(and(eq(factoryBales.companyId, companyId), ilike(factoryBales.referenceNumber, currentBaleRef.trim())));
      if (!currentBale) return res.status(404).json({ message: `Bale "${currentBaleRef}" not found` });
      if (!["RESERVED_FOR_ORDER", "RESERVED", "SOLD"].includes(currentBale.status)) {
        return res.status(400).json({
          message: `Bale "${currentBaleRef}" is ${currentBale.status} — it must be loaded in an order to be swapped`,
        });
      }

      // 2. Find replacement bale
      const [replacementBale] = await db
        .select()
        .from(factoryBales)
        .where(
          and(eq(factoryBales.companyId, companyId), ilike(factoryBales.referenceNumber, replacementBaleRef.trim()))
        );
      if (!replacementBale)
        return res.status(404).json({ message: `Replacement bale "${replacementBaleRef}" not found` });
      if (replacementBale.status !== "IN_STOCK") {
        return res.status(400).json({
          message: `Replacement bale "${replacementBaleRef}" is ${replacementBale.status} — it must be IN_STOCK to be used as a replacement`,
        });
      }

      // 3. Find the customerOrderBales row for the current bale
      const [orderBale] = await db
        .select()
        .from(customerOrderBales)
        .where(eq(customerOrderBales.baleId, currentBale.id));
      // A refusal writes nothing: the unlinked bale keeps its status.
      if (!orderBale) return res.status(400).json({ message: "No order link found for the current bale" });

      // 4. Find the order
      const [order] = await db
        .select()
        .from(customerOrders)
        .where(and(eq(customerOrders.id, orderBale.orderId), eq(customerOrders.companyId, companyId)));
      if (!order) return res.status(404).json({ message: "Associated order not found" });

      await swapOrderBales({ companyId, order, currentBale, replacementBale, orderBale, userId, username });

      const [finalOrder] = await db.select().from(customerOrders).where(eq(customerOrders.id, order.id));
      res.json({
        message: "Bale swapped successfully",
        orderId: order.id,
        orderStatus: finalOrder?.status,
        invoiceNumber: finalOrder?.invoiceNumber,
        newGrandTotal: finalOrder?.grandTotal,
        replacedRef: currentBale.referenceNumber,
        replacementRef: replacementBale.referenceNumber,
      });
    } catch (error: unknown) {
      if (error instanceof FactoryInvoiceRateRefusalError) return res.status(409).json(error.body);
      const closed = closedPeriodErrorResponse(error);
      if (closed) return res.status(closed.status).json(closed.body);
      logger.error("Error swapping bale:", { error: error });
      sendHttpError(res, error);
    }
  });
}
