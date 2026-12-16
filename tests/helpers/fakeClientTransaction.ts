/**
 * A real drizzle transaction for unit tests that stub the database.
 *
 * The returned value is a genuine drizzle `NodePgTransaction` with the
 * application's schema attached (a real `DbTransaction`): drizzle builds and
 * renders every statement exactly as in production. Only the pg client under
 * it is replaced: each statement's SQL text and bound parameters go to
 * `answer`, whose rows drizzle hands back to the code under test.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import * as schema from "@shared/schema";
import type { DbTransaction } from "../../server/db";

export interface FakeQueryResult {
  rows: unknown[];
  rowCount?: number | null;
}

/** Answers one statement: its rendered SQL text and parameters. */
export type FakeQueryAnswer = (text: string, params: unknown[]) => FakeQueryResult | Promise<FakeQueryResult>;

const TRANSACTION_CONTROL = /^(begin|commit|rollback)$/;

/**
 * Opens a drizzle transaction on a client whose statements `answer` serves.
 * The transaction's own begin/commit are acknowledged without reaching
 * `answer`, so `answer` sees only the statements of the code under test.
 */
export async function transactionOver(answer: FakeQueryAnswer): Promise<DbTransaction> {
  // drizzle only calls `query(config, params)` on a non-pool client; this is
  // that one method, under pg's own client type.
  const client = {
    query: async (config: { text: string }, params?: unknown[]) =>
      TRANSACTION_CONTROL.test(config.text) ? { rows: [] } : answer(config.text, params ?? []),
  } as PoolClient;
  const opened: { tx?: DbTransaction } = {};
  await drizzle(client, { schema }).transaction(async (tx) => {
    opened.tx = tx;
  });
  if (!opened.tx) throw new Error("drizzle did not open a transaction");
  return opened.tx;
}
