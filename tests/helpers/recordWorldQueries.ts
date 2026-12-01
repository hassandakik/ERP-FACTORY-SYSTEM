/**
 * Record every SQL statement a rolled-back world's client runs while `work`
 * executes (HTTP requests included, since the app's pool is routed to that
 * client). Whitespace is collapsed so callers can match statements simply.
 */
import type { PoolClient } from "pg";

export async function recordWorldQueries(client: PoolClient, work: () => Promise<unknown>): Promise<string[]> {
  const issued: string[] = [];
  const patched = client as unknown as { query: (...args: unknown[]) => unknown };
  const original = patched.query;
  patched.query = (text: unknown, ...rest: unknown[]) => {
    const sql = typeof text === "string" ? text : (text as { text?: string } | null)?.text;
    if (sql) issued.push(sql.replace(/\s+/g, " ").trim());
    return original.call(client, text, ...rest);
  };
  try {
    await work();
  } finally {
    patched.query = original;
  }
  return issued;
}

/** Statements that write a factory-owned or accounting table. */
export function businessWrites(issued: string[]): string[] {
  return issued.filter(
    (sql) =>
      /^(INSERT|UPDATE|DELETE)\b/i.test(sql) &&
      /\b(factory_\w+|vouchers|voucher_entries|ledger_accounts|customer_balances)\b/i.test(sql)
  );
}
