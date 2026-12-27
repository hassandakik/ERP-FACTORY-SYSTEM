import { db } from "../../../../db";
import { customerOrders, customerProformaLines } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { defined } from "@shared/defined";
import { toMoney } from "../../../../lib/money";
import { repairOrderPerKgPrices } from "./repairOrderPerKgPrices";
import { getErrorMessage } from "../../../../lib/httpHandlers";

export async function repairPerKgPrices(companyId: number) {
  const ordersToScan = await db
    .select({ id: customerOrders.id, proformaIdUsed: customerOrders.proformaIdUsed })
    .from(customerOrders)
    .where(
      and(
        eq(customerOrders.companyId, companyId),
        sql`${customerOrders.status} IN ('LOADING', 'PENDING_VERIFICATION')`,
        sql`${customerOrders.proformaIdUsed} IS NOT NULL`
      )
    );

  let ordersScanned = 0;
  let balesRepaired = 0;
  const changedOrderIds: number[] = [];
  const errors: string[] = [];

  for (const order of ordersToScan) {
    ordersScanned++;
    try {
      // Fetch all proforma lines for this order's proforma that use per_kg
      const proformaPerKgLines = await db
        .select({
          articleCode: customerProformaLines.articleCode,
          pricingMode: customerProformaLines.pricingMode,
          pricePerKg: customerProformaLines.pricePerKg,
        })
        .from(customerProformaLines)
        .where(
          and(
            eq(customerProformaLines.proformaId, defined(order.proformaIdUsed, "order proforma id")),
            sql`${customerProformaLines.pricingMode} = 'per_kg'`,
            sql`${customerProformaLines.pricePerKg} IS NOT NULL AND ${customerProformaLines.pricePerKg}::numeric > 0`
          )
        );

      if (proformaPerKgLines.length === 0) continue;

      const perKgMap = new Map<string, ReturnType<typeof toMoney>>();

      indexWeightPrices();

      // These orders are not finalized (LOADING / PENDING_VERIFICATION): no
      // invoice journal or customer balance moves; the order row is locked.
      const repaired = await repairOrderPerKgPrices({ companyId, order, perKgMap });

      if (repaired > 0) {
        balesRepaired += repaired;
        changedOrderIds.push(order.id);
      }

      function indexWeightPrices() {
        for (const pl of proformaPerKgLines) {
          if (pl.articleCode && pl.pricePerKg) {
            perKgMap.set(pl.articleCode.toLowerCase(), toMoney(String(pl.pricePerKg)));
          }
        }
      }
    } catch (err: unknown) {
      errors.push(`Order ${order.id}: ${getErrorMessage(err)}`);
    }
  }
  return { ordersScanned, balesRepaired, changedOrderIds, errors };
}
