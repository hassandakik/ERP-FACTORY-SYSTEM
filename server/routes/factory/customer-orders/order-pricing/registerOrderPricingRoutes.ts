// Extracted from ./orderPricingRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";

import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { repriceOrderInput } from "./registerOrderPricingRoutesSchemas";

import { orderIdOf, orderWithDetails, pricingErrorResponse } from "./repriceOrderTx";
import { registerOrderRepricingRoutes } from "./registerOrderRepricingRoutes";

import { repriceOrderFromProduction } from "../../../../services/factory/customer-orders/order-pricing/repriceOrderFromProduction";
import { repriceOrder } from "../../../../services/factory/customer-orders/order-pricing/repriceOrder";

export function registerOrderPricingRoutes(app: Express) {
  app.post(
    "/api/factory/customer-orders/:id/reprice",
    requireAuth,
    validateRequest(repriceOrderInput),
    async (req: Request, res: Response) => {
      try {
        const ids = orderIdOf(req, res);
        if (!ids) return;
        const { companyId, orderId } = ids;

        // "Apply Current Prices" = use the CURRENT catalogue selling price as primary source.
        // Proforma price is only a fallback if no catalogue price is found for that article.
        const repriced = await repriceOrder({ companyId, orderId });

        res.json(await orderWithDetails(orderId, repriced, req.session));
      } catch (error: unknown) {
        pricingErrorResponse(res, error, "Error repricing order:");
      }
    }
  );

  // Apply PRODUCTION prices to all bales in this order
  app.post(
    "/api/factory/customer-orders/:id/reprice-production",
    requireAuth,
    validateRequest(repriceOrderInput),
    async (req: Request, res: Response) => {
      try {
        const ids = orderIdOf(req, res);
        if (!ids) return;
        const { companyId, orderId } = ids;

        const repriced = await repriceOrderFromProduction({ companyId, orderId });

        res.json(await orderWithDetails(orderId, repriced, req.session));
      } catch (error: unknown) {
        pricingErrorResponse(res, error, "Error repricing order with production prices:");
      }
    }
  );

  registerOrderRepricingRoutes(app);

  // ─────── CONTAINER DOCUMENT TYPES ───────
}
