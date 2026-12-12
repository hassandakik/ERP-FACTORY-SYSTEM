import { and, eq, sql } from "drizzle-orm";
import { customerBalances } from "@shared/schema";
import type Decimal from "decimal.js";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";

/**
 * A customer's running balance in one company (debits minus credits on
 * customer_balances), read inside the caller's transaction so the next row's
 * balance_after follows on from it.
 */
export async function customerRunningBalanceTx(
  tx: DbTransaction,
  companyId: number,
  customerId: number,
): Promise<Decimal> {
  const [row] = await tx
    .select({ net: sql<string>`COALESCE(SUM(debit_amount::numeric - credit_amount::numeric), 0)` })
    .from(customerBalances)
    .where(and(eq(customerBalances.customerId, customerId), eq(customerBalances.companyId, companyId)));
  return toMoney(row?.net);
}
