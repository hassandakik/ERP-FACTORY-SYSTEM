import type { Express, Request, Response } from "express";
import { applyArticlePricing } from "../../../../services/factory/customer-orders/order-pricing/applyArticlePricing";
export { loadRepriced } from "../../../../services/factory/customer-orders/order-pricing/applyArticlePricing";
import { orderIdOf, pricingErrorResponse } from "./repriceOrderTx";
import { parseMoneyInput } from "../../../../lib/money";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { repriceArticleInput } from "./registerOrderPricingRoutesSchemas";
import { orderAnswer } from "../bookingInfo";
export function registerArticleRepricing(app: Express) {
  app.patch(
    "/api/factory/customer-orders/:id/bales/reprice-article",
    requireAuth,
    validateRequest(repriceArticleInput),
    async (req: Request, res: Response) => {
      try {
        const ids = orderIdOf(req, res);
        if (!ids) return;
        const { companyId, orderId } = ids;
        const { articleCode, pricePerBale } = req.body;

        if (!articleCode || pricePerBale === undefined || pricePerBale === null) {
          return res.status(400).json({ message: "articleCode and pricePerBale are required" });
        }

        const price = parseMoneyInput(pricePerBale);
        if (!price || price.lessThan(0)) {
          return res.status(400).json({ message: "Invalid price value" });
        }

        const { result, updatedOrder } = await applyArticlePricing(companyId, orderId, articleCode, price);
        res.json(orderAnswer(req.session, { ...updatedOrder, ...result }));
      } catch (error: unknown) {
        pricingErrorResponse(res, error, "Error repricing article:");
      }
    }
  );
}
