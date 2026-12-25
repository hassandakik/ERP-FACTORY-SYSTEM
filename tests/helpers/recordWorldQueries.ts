/**
 * Record every SQL statement a rolled-back world's client runs while `work`
 * executes (HTTP requests included, since the app's pool is routed to that
 * client). Whitespace is collapsed so callers can match statements simply.
 */
import type { PoolClient } from "pg";

import type { FactoryWorld } from "./rolledBackFactoryApp";

export async function recordWorldQueries(client: PoolClient, work: () => Promise<unknown>): Promise<string[]> {
  const issued: string[] = [];
  const original = client.query;
  const query = original.bind(client) as (...args: unknown[]) => unknown;
  Object.defineProperty(client, "query", {
    configurable: true,
    writable: true,
    value: (text: unknown, ...rest: unknown[]) => {
      const sql = typeof text === "string" ? text : (text as { text?: string } | null)?.text;
      if (sql) issued.push(sql.replace(/\s+/g, " ").trim());
      return query(text, ...rest);
    },
  });
  try {
    await work();
  } finally {
    client.query = original;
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

/** GET a path twice (the first call fills any cache) and return the second answer with how many reads it issued. */
export async function readCost<T>(world: Pick<FactoryWorld, "client" | "agent">, path: string) {
  await world.agent.get(path).expect(200);
  let body = undefined as T;
  const issued = await recordWorldQueries(world.client, async () => {
    body = (await world.agent.get(path).expect(200)).body as T;
  });
  return { body, reads: issued.filter((sql) => /^(SELECT|WITH)\b/i.test(sql)).length };
}
