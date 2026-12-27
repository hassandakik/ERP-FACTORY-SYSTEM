import { db } from "../../../../db";
import {
  repriceOrderTx,
  type PriceUpdate,
  changedPrice,
} from "../../../../routes/factory/customer-orders/order-pricing/repriceOrderTx";
import { cataloguePricesTx, baleProductPricesTx } from "./orderPricingData";
import { customerProformaLines } from "@shared/schema";
import { eq } from "drizzle-orm";

interface RepriceOrderInput {
  companyId: number;
  orderId: number;
}

export function repriceOrder({ companyId, orderId }: RepriceOrderInput) {
  return db.transaction((tx) =>
    repriceOrderTx(
      tx,
      companyId,
      orderId,
      (order) =>
        ["DRAFT", "LOADING", "PENDING_VERIFICATION", "VERIFIED", "FINALIZED"].includes(order.status)
          ? null
          : "Cannot reprice a cancelled order",
      async (order, orderBales) => {
        // 1. Collect all unique article codes and bale IDs from this order
        const articleCodes = [...new Set(orderBales.map((b) => b.articleCode).filter(Boolean) as string[])];
        const baleIds = [...new Set(orderBales.map((b) => b.baleId).filter(Boolean))];

        const cataloguePriceMap = await cataloguePricesTx(tx, articleCodes, companyId);

        const baleIdPriceMap = await baleProductPricesTx(tx, baleIds);

        // 3. Proforma prices as fallback for articles not in catalogue
        const proformaMap = new Map<string, string>();
        if (order.proformaIdUsed) {
          const proformaLines = await tx
            .select()
            .from(customerProformaLines)
            .where(eq(customerProformaLines.proformaId, order.proformaIdUsed));
          for (const pl of proformaLines) {
            if (pl.articleCode) proformaMap.set(pl.articleCode.toLowerCase(), pl.pricePerBale);
          }
        }

        const updates: PriceUpdate[] = [];

        applyOrderSellingPrices();
        return updates;

        function applyOrderSellingPrices() {
          for (const bale of orderBales) {
            const codeKey = bale.articleCode?.toLowerCase().trim();
            // Priority 1: catalogue price by article code
            // Priority 2: catalogue price via bale→product chain (baleId lookup)
            // Priority 3: proforma price
            const rawPrice =
              (codeKey ? cataloguePriceMap.get(codeKey) : undefined) ??
              (bale.baleId ? baleIdPriceMap.get(bale.baleId) : undefined) ??
              (codeKey ? proformaMap.get(codeKey) : undefined) ??
              null;
            // Skip if the price is 0 (not yet set) or already identical
            const price = changedPrice(rawPrice, bale.priceUsed);
            if (price) updates.push({ baleRowId: bale.id, price });
          }
        }
      }
    )
  );
}
