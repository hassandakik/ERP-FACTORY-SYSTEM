import { and, eq, inArray, isNull, sql, type SQLWrapper } from "drizzle-orm";
import { customerOrderBales, customerOrders, factoryBales } from "@shared/schema";
import { db } from "../../db";

export const BALE_LOADING_ORDER_STATUSES = ["DRAFT", "LOADING"] as const;
export const BALE_RESERVED_ORDER_STATUSES = ["PENDING_VERIFICATION", "VERIFIED"] as const;
export const BALE_PENDING_ORDER_STATUSES = [...BALE_LOADING_ORDER_STATUSES, ...BALE_RESERVED_ORDER_STATUSES] as const;
export const BALE_COMPLETED_ORDER_STATUSES = ["FINALIZED", "DISPATCHED", "SOLD"] as const;
export const BALE_CURRENT_ORDER_STATUSES = [...BALE_PENDING_ORDER_STATUSES, ...BALE_COMPLETED_ORDER_STATUSES] as const;

/** Retained scan rows on deleted or cancelled orders are audit history, not current stock commitments. */
export function currentBaleOrderConditions(
  companyId: number,
  statuses: readonly string[] = BALE_CURRENT_ORDER_STATUSES
) {
  return and(
    eq(customerOrders.companyId, companyId),
    isNull(customerOrders.deletedAt),
    inArray(customerOrders.status, [...statuses])
  );
}

/** Correlated predicate shared by stock availability and product-history totals. */
export function hasCurrentBaleOrder(
  companyId: number,
  statuses: readonly string[] = BALE_CURRENT_ORDER_STATUSES,
  baleId: SQLWrapper = factoryBales.id
) {
  return sql<boolean>`EXISTS (
    SELECT 1 FROM ${customerOrderBales}
    INNER JOIN ${customerOrders} ON ${customerOrders.id} = ${customerOrderBales.orderId}
    WHERE ${customerOrderBales.baleId} = ${baleId}
      AND ${currentBaleOrderConditions(companyId, statuses)}
  )`;
}

export function currentBaleOrderPriority(status: string): number {
  return ["FINALIZED", "SOLD", "DISPATCHED", "VERIFIED", "PENDING_VERIFICATION", "LOADING", "DRAFT"].indexOf(status);
}

/** V5 keeps the stored bale IN_STOCK while its current order determines its displayed state. */
export function effectiveBaleStatus(storedStatus: string, orderStatus?: string | null): string {
  if (storedStatus !== "IN_STOCK" || !orderStatus) return storedStatus;
  if ((BALE_COMPLETED_ORDER_STATUSES as readonly string[]).includes(orderStatus)) return "SOLD";
  if ((BALE_LOADING_ORDER_STATUSES as readonly string[]).includes(orderStatus)) return "LOADING";
  if ((BALE_RESERVED_ORDER_STATUSES as readonly string[]).includes(orderStatus)) return "RESERVED_FOR_ORDER";
  return storedStatus;
}

export async function withCurrentBaleOrderState<T extends { id: number; status: string }>(
  bales: T[],
  companyId: number
): Promise<Array<T & { isInLoadingOrder: boolean }>> {
  const inStockIds = bales.filter((bale) => bale.status === "IN_STOCK").map((bale) => bale.id);
  const statuses = new Map<number, string>();
  if (inStockIds.length > 0) {
    const rows = await db
      .select({ baleId: customerOrderBales.baleId, orderStatus: customerOrders.status })
      .from(customerOrderBales)
      .innerJoin(customerOrders, eq(customerOrderBales.orderId, customerOrders.id))
      .where(and(inArray(customerOrderBales.baleId, inStockIds), currentBaleOrderConditions(companyId)));
    for (const row of rows) {
      const previous = statuses.get(row.baleId);
      if (!previous || currentBaleOrderPriority(row.orderStatus) < currentBaleOrderPriority(previous)) {
        statuses.set(row.baleId, row.orderStatus);
      }
    }
  }
  return bales.map((bale) => {
    const status = effectiveBaleStatus(bale.status, statuses.get(bale.id));
    return { ...bale, status, isInLoadingOrder: status === "LOADING" };
  });
}
