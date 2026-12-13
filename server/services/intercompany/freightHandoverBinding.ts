import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { sqlArray } from "../../lib/sqlArray";

/**
 * Checks, in one statement, that a recorded freight handover binds every
 * original trade to the successor account. public.properties_freight_handover_ok
 * is a STABLE, read-only SQL function, so evaluating it over the whole trade list
 * at once is equivalent to calling it once per trade in the same transaction.
 *
 * Returns the first trade (in the given order) that does not bind, or null.
 * Must run after the handover audit event is inserted in the same transaction.
 */
export async function firstUnboundFreightHandoverTrade(
  tx: DbTransaction,
  handoverEventId: number,
  tradeIds: readonly number[],
  successorAccountId: number
): Promise<number | null> {
  if (tradeIds.length === 0) return null;
  const result = await tx.execute<{ trade_id: number }>(sql`
    SELECT t.trade_id
      FROM unnest(${sqlArray([...tradeIds])}) WITH ORDINALITY AS t(trade_id, ord)
     WHERE public.properties_freight_handover_ok(${handoverEventId}, t.trade_id, ${successorAccountId}) IS NOT TRUE
     ORDER BY t.ord
     LIMIT 1`);
  const unbound = result.rows[0]?.trade_id;
  return unbound == null ? null : Number(unbound);
}
