// Extracted from ./registerOrderRepricingRoutes.ts
import type { Express, Request, Response } from "express";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { repriceArticleInput } from "./registerOrderPricingRoutesSchemas";
import { customerOrders } from "@shared/schema";
import { eq } from "drizzle-orm";
import { moneyString, parseMoneyInput } from "../../../../lib/money";
import {
  changedPrice,
  notCancelled,
  orderIdOf,
  pricingErrorResponse,
  repriceOrderTx,
  type PriceUpdate,
} from "./repriceOrderTx";

export async function loadRepriced(companyId: number, orderId: number, priceMap: Map<string, string>) {
  return await db.transaction((tx) =>
    repriceOrderTx(
      tx,
      companyId,
      orderId,
      notCancelled,
      async (_order, orderBales) => {
        const updates: PriceUpdate[] = [];
        for (const bale of orderBales) {
          const key = bale.articleCode?.toLowerCase().trim();
          if (!key) continue;
          const price = changedPrice(priceMap.get(key) || null, bale.priceUsed);
          if (price) updates.push({ baleRowId: bale.id, price });
        }
        return updates;
      },
      "Order has no bales"
    )
  );
}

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

        const result = await db.transaction((tx) =>
          repriceOrderTx(
            tx,
            companyId,
            orderId,
            notCancelled,
            async (_order, bales) =>
              bales
                .filter((bale) => moneyString(price) !== moneyString(bale.priceUsed))
                .map((bale) => ({ baleRowId: bale.id, price })),
            "Order has no bales to reprice",
            articleCode
          )
        );
        const [updatedOrder] = await db.select().from(customerOrders).where(eq(customerOrders.id, orderId));
        res.json({ ...updatedOrder, ...result });
      } catch (error: unknown) {
        pricingErrorResponse(res, error, "Error repricing article:");
      }
    }
  );
}
