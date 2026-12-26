import { errorFacts } from "@shared/errorFacts";
import { sql } from "drizzle-orm";
import { HttpError } from "../../lib/httpError";
import type { RetailTransaction } from "./retailStockLedger";
import { lockInventoryRowExact } from "./retailStockLedger";
import { createRetailSaleInTx } from "./retail-sale/createRetailSaleInTx";
import type { RetailSaleInput } from "./retail-sale/retailSaleServiceLoadSaleResponse";

type Allocation = { variant_id: number; quantity: number };

/** Names the variant and both quantities, so the order can be corrected. */
function notEnoughStock(allocation: Allocation, stock: { quantity: number | string }): HttpError {
  return HttpError.about(
    409,
    "Insufficient stock for online order",
    errorFacts({ item: `#${allocation.variant_id}`, available: stock.quantity, requested: allocation.quantity })
  );
}

/** Called only from the authorized POS sale route. All writes share the sale transaction. */
export async function fulfillOnlineOrderTx(
  tx: RetailTransaction,
  orderId: string,
  requestHash: string,
  input: RetailSaleInput
) {
  const { companyId, locationId } = input;
  const order = (
    await tx.execute<{ status: string; customer_name: string }>(sql`
    SELECT status,customer_name FROM retail_online_orders
    WHERE company_id=${companyId} AND id=${orderId} FOR UPDATE
  `)
  ).rows[0];
  if (!order) throw new Error("Online order unavailable");
  const prior = (
    await tx.execute<{ sale_id: number; request_hash: string }>(sql`
    SELECT sale_id,request_hash FROM retail_online_fulfillments
    WHERE company_id=${companyId} AND order_id=${orderId} AND location_id=${locationId}
  `)
  ).rows[0];
  if (prior) {
    if (prior.request_hash !== requestHash)
      throw new Error("Online order location already fulfilled; refresh the inbox");
    return { saleId: prior.sale_id, replayed: true };
  }
  if (order.status !== "approved") throw new Error("Online order must be approved before fulfillment");
  if (!input.payments?.length) throw new Error("Explicit payment is required for online order fulfillment");
  const allocations = (
    await tx.execute<Allocation>(sql`
    SELECT variant_id,quantity FROM retail_online_allocations
    WHERE company_id=${companyId} AND order_id=${orderId} AND location_id=${locationId}
    ORDER BY variant_id
  `)
  ).rows;
  assertExactAllocation(allocations, input.items);
  const sale = await createRetailSaleInTx(
    tx,
    {
      ...input,
      canSellNegativeStock: false,
      customer: input.customer?.id ? input.customer : { id: null, name: order.customer_name },
    },
    async (saleId, priced) => {
      if (priced.totalAmount <= 0) throw new Error("Online order sale must have a positive payment total");
      // Core POS has locked company/variants; lock allocated inventory before
      // removing our hold. Other transactions never see the hold released early.
      for (const allocation of allocations) {
        const stock = await lockInventoryRowExact(tx, companyId, allocation.variant_id, locationId);
        if (Number(stock.quantity) < allocation.quantity) throw notEnoughStock(allocation, stock);
      }
      await tx.execute(sql`
      INSERT INTO retail_online_fulfillments(company_id,order_id,location_id,sale_id,actor_id,request_hash)
      VALUES (${companyId},${orderId},${locationId},${saleId},${input.userId},${requestHash})
    `);
    }
  );
  // Never attach an unrelated existing POS sale with a reused key.
  if (sale.replayed) throw new Error("Online order sale key already used");
  await tx.execute(sql`
    UPDATE retail_online_orders o SET status='completed',decided_at=statement_timestamp(),decided_by=${input.userId}
    WHERE o.company_id=${companyId} AND o.id=${orderId} AND NOT EXISTS (
      SELECT 1 FROM retail_online_allocations a WHERE a.company_id=o.company_id AND a.order_id=o.id
      AND NOT EXISTS (SELECT 1 FROM retail_online_fulfillments f WHERE f.company_id=a.company_id
        AND f.order_id=a.order_id AND f.location_id=a.location_id)
    )
  `);
  return sale;
}

export function assertExactAllocation(allocations: Allocation[], items: RetailSaleInput["items"]) {
  const quantityByVariant = new Map(items.map((item) => [item.variantId, item.quantity]));
  if (
    !allocations.length ||
    items.length !== allocations.length ||
    quantityByVariant.size !== items.length ||
    allocations.some((a) => quantityByVariant.get(a.variant_id) !== a.quantity)
  )
    throw new Error("Online order sale must match the exact reserved location and quantities");
}
