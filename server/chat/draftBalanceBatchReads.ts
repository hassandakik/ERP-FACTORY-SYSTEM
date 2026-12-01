import { sql } from "drizzle-orm";
import { db } from "../db";
import { resultRows } from "../lib/queryResult";
import { toMoney } from "../lib/money";

/**
 * Read-only chat draft enrichment: gather all requested item quantities in
 * one company-and-location-scoped database query.
 *
 * Draft numbers are informational, never an authorization or posting balance.
 * The authoritative write paths revalidate stock when a draft is submitted.
 */
function validIds(ids: readonly unknown[]): number[] {
  return [...new Set(ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
}

/**
 * Amount for a draft line. Valid ids with no rows are a zero balance; ids that
 * are not positive integers have no balance at all (undefined), matching the
 * previous per-line lookup, which failed and left the field unset.
 */
export function draftAmountFor(amounts: ReadonlyMap<number, number>, id: unknown): number | undefined {
  const [validId] = validIds([id]);
  return validId === undefined ? undefined : (amounts.get(validId) ?? 0);
}

/** Error code for a draft line whose id is not a positive integer. */
export const CHAT_DRAFT_INVALID_ID = "CHAT_DRAFT_INVALID_ID" as const;

/** Like draftAmountFor, but rejects an invalid id so the caller's enrichment guard skips the draft numbers. */
export function requireDraftAmount(amounts: ReadonlyMap<number, number>, id: unknown): number {
  const amount = draftAmountFor(amounts, id);
  if (amount === undefined) throw new Error(CHAT_DRAFT_INVALID_ID);
  return amount;
}

export async function loadChatDraftStockQuantities(
  companyId: number,
  locationId: number,
  requestedIds: readonly unknown[]
): Promise<Map<number, number>> {
  const ids = validIds(requestedIds);
  if (!ids.length) return new Map();
  const result = await db.execute(sql`
    SELECT stock_item_id AS "stockItemId",
      COALESCE(SUM(CAST(quantity AS numeric)), 0)::text AS qty
    FROM inventory
    WHERE company_id = ${companyId}
      AND location_id = ${locationId}
      AND stock_item_id IN (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `
      )})
    GROUP BY stock_item_id
  `);
  return new Map(resultRows(result).map((row) => [Number(row.stockItemId), toMoney(row.qty as string).toNumber()]));
}

export async function loadChatDraftAccountBalances(
  companyId: number,
  requestedIds: readonly unknown[]
): Promise<Map<number, number>> {
  const ids = validIds(requestedIds);
  if (!ids.length) return new Map();
  const result = await db.execute(sql`
    SELECT ve.ledger_account_id AS "ledgerAccountId",
      (
        COALESCE(SUM(CAST(ve.debit_amount AS numeric)), 0) -
        COALESCE(SUM(CAST(ve.credit_amount AS numeric)), 0)
      )::text AS net
    FROM voucher_entries ve
    JOIN vouchers v ON v.id = ve.voucher_id
      AND v.deleted_at IS NULL
      AND v.optional = false
      AND v.company_id = ${companyId}
    WHERE ve.ledger_account_id IN (${sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `
    )})
    GROUP BY ve.ledger_account_id
  `);
  return new Map(resultRows(result).map((row) => [Number(row.ledgerAccountId), toMoney(row.net as string).toNumber()]));
}
