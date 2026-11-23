// Extracted from ./handleGetFactoryV5StockAllocationStep1.ts
import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { sqlArray } from "../../../lib/sqlArray";
import { ACTIVE_ORDER_STATUSES } from "./_helpers";
import { resultRows } from "../../../lib/queryResult";
import type { handleGetFactoryV5StockAllocationStep1Part1 } from "./handleGetFactoryV5StockAllocationStep1Part1";

// 4. Active orders per proforma (ACTIVE_ORDER_STATUSES, excludes CANCELLED)
type OrderRow = {
  id: number;
  proformaId: number;
  containerNumber: string | null;
  status: string;
  customerId: number;
};

export async function handleGetFactoryV5StockAllocationStep1Part2({
  proformaIds,
  companyId,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetFactoryV5StockAllocationStep1Part1>>, { done: false }>,
  "proformaIds" | "companyId"
>) {
  let ordersByProforma: OrderRow[] = [];
  if (proformaIds.length > 0) {
    const ordersRaw = await db.execute(
      sql`SELECT id, proforma_id_used AS "proformaId", container_number AS "containerNumber",
                     status, customer_id AS "customerId"
              FROM customer_orders
              WHERE company_id = ${companyId}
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
