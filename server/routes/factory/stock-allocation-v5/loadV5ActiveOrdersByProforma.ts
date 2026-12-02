// Extracted from ./loadV5StockAllocation.ts
import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { sqlArray } from "../../../lib/sqlArray";
import { ACTIVE_ORDER_STATUSES } from "./_helpers";
import { resultRows } from "../../../lib/queryResult";
import type { loadV5StockAvailability } from "./loadV5StockAvailability";

// 4. Active orders per proforma (ACTIVE_ORDER_STATUSES, excludes CANCELLED)
type OrderRow = {
  id: number;
  proformaId: number;
  containerNumber: string | null;
  status: string;
  customerId: number;
};

export async function loadV5ActiveOrdersByProforma({
  proformaIds,
  companyId,
}: Pick<Extract<Awaited<ReturnType<typeof loadV5StockAvailability>>, { done: false }>, "proformaIds" | "companyId">) {
  let ordersByProforma: OrderRow[] = [];
  if (proformaIds.length > 0) {
    const ordersRaw = await db.execute(
      sql`SELECT id, proforma_id_used AS "proformaId", container_number AS "containerNumber",
                     status, customer_id AS "customerId"
              FROM customer_orders
              WHERE company_id = ${companyId}
                AND deleted_at IS NULL
                AND proforma_id_used = ANY(${sqlArray(proformaIds)})
                AND status = ANY(${sqlArray(ACTIVE_ORDER_STATUSES as unknown as string[])})
              ORDER BY id`
    );
    ordersByProforma = resultRows<OrderRow>(ordersRaw).map((r) => ({
      id: Number(r.id),
      proformaId: Number(r.proformaId),
      containerNumber: r.containerNumber ?? null,
      status: r.status,
      customerId: Number(r.customerId),
    }));
  }
  return { ordersByProforma };
}
