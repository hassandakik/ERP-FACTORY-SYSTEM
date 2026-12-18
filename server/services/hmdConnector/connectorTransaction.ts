import { NodePgSession, NodePgTransaction } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import type { PoolClient } from "pg";
import type { DbTransaction } from "../../db";

import * as fullSchema from "@shared/schema";
import { createTableRelationsHelpers, extractTablesRelationalConfig } from "drizzle-orm";

const relations = extractTablesRelationalConfig(fullSchema, createTableRelationsHelpers);
const config = { fullSchema, schema: relations.tables, tableNamesMap: relations.tableNamesMap };
const dialect = new PgDialect();

function isErpTransaction(value: unknown, session: object): value is DbTransaction {
  return (
    value instanceof NodePgTransaction &&
    value._.session === session &&
    value._.fullSchema === config.fullSchema &&
    value._.schema === config.schema &&
    value._.tableNamesMap === config.tableNamesMap
  );
}

// The security store owns BEGIN, COMMIT and ROLLBACK on this checked-out client.
// Nested work must use savepoints on that same connection.
export function connectorTransaction(client: PoolClient): DbTransaction {
  const session = new NodePgSession(client, dialect, config);
  const transaction: unknown = new NodePgTransaction(dialect, session, config);
  if (!isErpTransaction(transaction, session)) throw new Error("ERP transaction binding failed");
  return transaction;
}
