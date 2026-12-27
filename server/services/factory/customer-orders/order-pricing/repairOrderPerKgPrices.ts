import { db } from "../../../../db";
import { lockCustomerOrderTx } from "../shared/orderChargeLedger";
import { customerOrderBales } from "@shared/schema";
import { eq } from "drizzle-orm";
import { toMoney, moneyString } from "../../../../lib/money";
import { recalculateOrderTotals } from "../../helpers/factoryRecordHelpers";
import type { Decimal } from "decimal.js";

interface RepairOrderPerKgPricesInput {
  companyId: number;
  order: { id: number; proformaIdUsed: number | null };
  perKgMap: Map<string, Decimal>;
}

export function repairOrderPerKgPrices({ companyId, order, perKgMap }: RepairOrderPerKgPricesInput) {
  return db.transaction(async (tx) => {
    const locked = await lockCustomerOrderTx(tx, companyId, order.id);
    if (!locked) return 0;
    // Find all bales in this order that match a per_kg article and have priceUsed = 0
    const bales = await tx
      .select({
        id: customerOrderBales.id,
        articleCode: customerOrderBales.articleCode,
        weight: customerOrderBales.weight,
        priceUsed: customerOrderBales.priceUsed,
      })
      .from(customerOrderBales)
      .where(eq(customerOrderBales.orderId, order.id));

    let count = 0;
    for (const bale of bales) {
      const key = (bale.articleCode || "").toLowerCase();
      const pkgRate = perKgMap.get(key);
      if (!pkgRate || pkgRate.isZero()) continue;
      if (!toMoney(String(bale.priceUsed || "0")).isZero()) continue; // already repaired — skip (idempotent)
      // Exact: 0.5 kg at 4.35 is 2.18; the float product gave 2.17.
      const newPrice = moneyString(toMoney(String(bale.weight || "0")).times(pkgRate));
      await tx.update(customerOrderBales).set({ priceUsed: newPrice }).where(eq(customerOrderBales.id, bale.id));
      count++;
    }
    if (count > 0) await recalculateOrderTotals(tx, order.id);
    return count;
  });
}
