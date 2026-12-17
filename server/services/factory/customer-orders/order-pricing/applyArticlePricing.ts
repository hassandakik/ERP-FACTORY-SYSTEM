import { db } from "../../../../db";

import { customerOrders } from "@shared/schema";
import { eq } from "drizzle-orm";
import { moneyString, parseMoneyInput } from "../../../../lib/money";
import {
  changedPrice,
  notCancelled,
  repriceOrderTx,
  type PriceUpdate,
} from "../../../../routes/factory/customer-orders/order-pricing/repriceOrderTx";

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

export async function applyArticlePricing(
  companyId: number,
  orderId: number,
  articleCode: string,
  price: NonNullable<ReturnType<typeof parseMoneyInput>>
) {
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
  return { updatedOrder, result };
}
