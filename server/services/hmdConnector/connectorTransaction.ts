import { NodePgSession, NodePgTransaction } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import type { PoolClient } from "pg";
import { db, type DbTransaction } from "../../db";

const dialect = new PgDialect();
// The security store owns BEGIN, COMMIT and ROLLBACK on this checked-out client.
// Nested work must use savepoints on that same connection.
export function connectorTransaction(client: PoolClient): DbTransaction {
  const { fullSchema, schema, tableNamesMap } = db._;
  if (!schema) throw new Error("ERP schema is unavailable");
  const config = { fullSchema, schema, tableNamesMap };
  return new NodePgTransaction(dialect, new NodePgSession(client, dialect, config), config);
}
