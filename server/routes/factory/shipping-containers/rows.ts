/**
 * factoryShippingContainerRoutes: ShippingContainerRow endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { customerOrders, customers, factoryShippingContainerRows } from "@shared/schema";
import { eq, and, desc, isNull, sql } from "drizzle-orm";
import { getCompanyId } from "./_helpers";
import { validateRequest } from "../../../lib/validateRequest";
import * as schemas from "./shippingContainerRouteSchemas";
import { registerShippingContainerRowStatusRoutes } from "./rowStatusRoutes";
import { registerShippingContainerRowRoutesPart1 } from "./registerShippingContainerRowRoutesPart1";

export function registerShippingContainerRowRoutes(app: Express) {
  // ── GET available-invoices for dropdown ──────────────────────────────────────
  // Must be registered BEFORE /:id routes so Express doesn't treat "available-invoices" as an id.
  app.get(
    "/api/factory/shipping-container-rows/available-invoices",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const rows = await db
          .select({
            id: customerOrders.id,
            invoiceNumber: customerOrders.invoiceNumber,
            customerName: customers.legalName,
            customerPhone: customers.phone,
            status: customerOrders.status,
            orderDate: customerOrders.orderDate,
            loadingDate: customerOrders.loadingStartedAt,
            finalizedDate: customerOrders.loadingFinalizedAt,
            containerNumber: customerOrders.containerNumber,
            shippingCompany: customerOrders.shippingCompany,
            destination: customerOrders.destination,
            grandTotal: customerOrders.grandTotal,
            alreadyHasRow: sql<boolean>`EXISTS (
            SELECT 1 FROM factory_shipping_container_rows fscr
            WHERE fscr.customer_order_id = ${customerOrders.id}
              AND fscr.company_id = ${companyId}
          )`,
          })
          .from(customerOrders)
          .leftJoin(customers, eq(customerOrders.customerId, customers.id))
          .where(
            and(
              eq(customerOrders.companyId, companyId),
              isNull(customerOrders.deletedAt),
              sql`${customerOrders.status} = ANY(ARRAY['LOADING','PENDING_VERIFICATION','VERIFIED','FINALIZED'])`
            )
          )
          .orderBy(desc(customerOrders.createdAt));

        res.json(rows);
      } catch (error: unknown) {
        logger.error("Error fetching available invoices:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ── POST sync: auto-create backing rows for all active orders ────────────────
  // Called on page load — idempotent, uses unique constraint to skip duplicates.
  app.post(
    "/api/factory/shipping-container-rows/sync",
    requireAuth,
    validateRequest(schemas.syncShippingRowsInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const orders = await db
          .select({ id: customerOrders.id, orderDate: customerOrders.orderDate })
          .from(customerOrders)
          .where(
            and(
              eq(customerOrders.companyId, companyId),
              isNull(customerOrders.deletedAt),
              sql`${customerOrders.status} = ANY(ARRAY['LOADING','PENDING_VERIFICATION','VERIFIED','FINALIZED'])`,
              sql`NOT EXISTS (
            SELECT 1 FROM factory_shipping_container_rows fscr
            WHERE fscr.customer_order_id = ${customerOrders.id}
              AND fscr.company_id = ${companyId}
          )`
            )
          );

        if (orders.length > 0) {
          await db
            .insert(factoryShippingContainerRows)
            .values(
              orders.map((o) => ({
                companyId,
                customerOrderId: o.id,
                orderDate: o.orderDate || new Date().toISOString().slice(0, 10),
              }))
            )
            .onConflictDoNothing();
        }

        res.json({ created: orders.length });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  registerShippingContainerRowRoutesPart1(app);

  // Mark done / restore / delete, registered last as before.
  registerShippingContainerRowStatusRoutes(app);
}
