#!/usr/bin/env node
/**
 * Put back the function permissions a logical backup leaves out.
 *
 * Backups are taken and restored with --no-acl so they fit any database server,
 * whatever its role names. That also drops the REVOKEs on functions PUBLIC must
 * not execute, and PostgreSQL lets PUBLIC execute every new function. The
 * startup schema gate then refuses to start the ERP on the restored database.
 *
 * Run once after pg_restore. It only takes away PUBLIC's EXECUTE on functions
 * migrations/manifest/schema.tsv closes to PUBLIC; it grants nothing, touches
 * no rows, and does nothing on a database that is already right.
 *
 *   RESTORE_DATABASE_URL=postgresql://.../erp_restore npm run db:restore:permissions
 */
import process from "node:process";
import pg from "pg";

import { resolveDatabaseSsl } from "../server/lib/databaseSsl.mjs";
import { readManifest } from "../server/schema/migrationRegistry.mjs";
import { compareSnapshots, takeCatalogSnapshot } from "../server/schema/schemaCatalog.mjs";
import { revokePublicExecuteSql } from "./db/lib/schemaDdl.mjs";

async function main() {
  const connectionString = process.env.RESTORE_DATABASE_URL;
  if (!connectionString) throw new Error("RESTORE_DATABASE_URL is required");
  const client = new pg.Client({
    connectionString,
    ssl: resolveDatabaseSsl(connectionString),
    connectionTimeoutMillis: 10_000,
  });
  await client.connect();
  try {
    const { changed } = compareSnapshots(readManifest(), await takeCatalogSnapshot(client));
    const opened = changed.filter(
      ({ expected, actual }) =>
        expected.kind === "function" && expected.def.publicExecute === false && actual.def.publicExecute !== false
    );
    await client.query("BEGIN");
    for (const { expected } of opened) await client.query(revokePublicExecuteSql(expected));
    await client.query("COMMIT");
    const revoked = opened.map(({ expected }) => expected.identity);
    console.log(JSON.stringify({ ok: true, revokedPublicExecute: revoked }, null, 2));
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Restoring function permissions failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
