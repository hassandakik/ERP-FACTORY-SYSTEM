import { and, eq, isNull } from "drizzle-orm";
import { salesItems, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney, type MoneyInput } from "../../../lib/money";
import { writeAuditEvent } from "../../audit";

export interface CorrectionActor {
  userId: string;
  username: string;
  reason: string;
}

type SaleLine = typeof salesItems.$inferSelect;

/** Gives a sale line its cost: the cost it reports and the value it took out of stock become the same amount. */
export async function bookSaleCost(
  tx: DbTransaction,
  companyId: number,
  line: SaleLine,
  cost: MoneyInput,
  actor: CorrectionActor
) {
  const quantity = toMoney(line.quantity);
  if (quantity.isZero()) throw new Error("sale-line-without-quantity", { cause: { id: line.id } });
  const total = toMoney(cost);
  const saved = {
    totalCost: total.toFixed(2),
    valueMoved: total.toFixed(2),
    costPrice: total.div(quantity).toFixed(2),
    profit: toMoney(line.totalSales).minus(total).toFixed(2),
  };
  await tx.update(salesItems).set(saved).where(eq(salesItems.id, line.id));
  await writeAuditEvent(
    {
      ...actor,
      companyId,
      action: "update",
      tableName: "sales_items",
      recordId: line.id,
      recordIdentifier: `voucher:${line.voucherId}`,
      changes: {
        totalCost: { old: line.totalCost, new: saved.totalCost },
        valueMoved: { old: line.valueMoved, new: saved.valueMoved },
        costPrice: { old: line.costPrice, new: saved.costPrice },
        profit: { old: line.profit, new: saved.profit },
      },
    },
    tx
  );
}

/** Lines of one sale that kept an older cost than the stock they took out get the cost of that stock. */
export async function matchSaleCostToStockTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  actor: CorrectionActor
) {
  const rows = await tx
    .select({ line: salesItems })
    .from(salesItems)
    .innerJoin(vouchers, eq(vouchers.id, salesItems.voucherId))
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt)))
    .for("update", { of: salesItems });
  const different = rows.flatMap(({ line }) =>
    line.valueMoved !== null && !toMoney(line.totalCost).eq(line.valueMoved) ? [line] : []
  );
  for (const line of different) await bookSaleCost(tx, companyId, line, line.valueMoved, actor);
  return different.length;
}
