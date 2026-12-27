import { emptyBody, emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

/**
 * Per-account opening balance plus its posted debit/credit totals.
 *
 * Every amount here is a `numeric` column or a `SUM(numeric)`, which the driver
 * returns as a decimal string, and the opening columns are nullable for an
 * account that never had one set.
 */
export interface AccountBalanceAggregateRow {
  opening_balance: string | null;
  opening_balance_side: string | null;
  total_debit: string | null;
  total_credit: string | null;
}

export const initializeBalancesInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
