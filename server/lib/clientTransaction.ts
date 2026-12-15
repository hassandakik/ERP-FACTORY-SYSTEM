/**
 * A drizzle transaction handle over a pg client whose transaction the caller owns.
 *
 * Edge appliers receive a pg client that the outbox replay has already opened a
 * transaction on (BEGIN ... COMMIT is owned by the caller). The posting and
 * inventory services they call take a `DbTransaction`, so this hands them a real
 * drizzle `NodePgTransaction` over that client: same dialect, a NodePgSession on
 * the client and the relational schema config, as `drizzle(client, { schema })`
 * builds, with no logger or cache.
 *
 * Statements run on the caller's client exactly as they did through a
 * `drizzle(client)` handle. The one difference is a nested `tx.transaction(...)`:
 * a transaction handle opens a SAVEPOINT inside the caller's transaction, where a
 * database handle would have sent BEGIN/COMMIT on a client already inside one.
 *
 * Why it goes through `.transaction()`: the transaction type for this schema is
 * only nameable as drizzle computes it for `db.transaction` (DbTransaction);
 * re-instantiating NodePgTransaction for @shared/schema exceeds the compiler's
 * instantiation depth. So the session's `transaction` is replaced by one that
 * sends no BEGIN (the caller owns it) and passes a NodePgTransaction to the
 * callback, and drizzle's typed `transaction` method supplies the type.
 */
import { createTableRelationsHelpers, extractTablesRelationalConfig } from "drizzle-orm";
import {
  drizzle,
  NodePgDatabase,
  NodePgSession,
  NodePgTransaction,
  type NodePgClient,
} from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";

import * as schema from "@shared/schema";
import type { DbTransaction } from "../db";

// The relational schema config, built as drizzle() builds it. The runtime copy
// types its tables loosely; the typed copy comes from drizzle.mock(), which
// builds the same config without a connection and types it for this schema.
const runtimeTables = extractTablesRelationalConfig(schema, createTableRelationsHelpers);
const runtimeConfig = { fullSchema: schema, schema: runtimeTables.tables, tableNamesMap: runtimeTables.tableNamesMap };
const { fullSchema, schema: typedTables, tableNamesMap } = drizzle.mock({ schema })._;
if (!typedTables) throw new Error("drizzle did not build a relational schema config for @shared/schema.");
const typedConfig = { fullSchema, schema: typedTables, tableNamesMap };

export function clientTransaction(client: NodePgClient): DbTransaction {
  const dialect = new PgDialect();
  const session = new NodePgSession(client, dialect, runtimeConfig);
  session.transaction = async (work) => work(new NodePgTransaction(dialect, session, runtimeConfig));
  const database = new NodePgDatabase<typeof schema>(dialect, session, typedConfig);

  // PgDatabase.transaction calls session.transaction synchronously, and the
  // replacement above calls the callback synchronously, so the handle is
  // captured before this function returns. Nothing is awaited or committed.
  let captured: DbTransaction | undefined;
  void database.transaction(async (tx) => {
    captured = tx;
  });
  if (!captured) throw new Error("clientTransaction: drizzle did not supply a transaction handle synchronously.");
  return captured;
}
