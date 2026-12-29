// Full offline mode (Phase A3b): builds and updates the PC's own database with
// the migrations in this app.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { emptyForRebuild } from "./schemaUpgrade.mjs";

export function buildLocalDatabase(databaseUrl) {
  const migrate = fileURLToPath(new URL("../../db/migrate.mjs", import.meta.url));
  execFileSync(process.execPath, [migrate, "apply"], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      DATABASE_URL: databaseUrl,
      PGSSLMODE: "disable",
      MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS",
    },
    stdio: "pipe",
  });
}

const reachable = (url) =>
  fetch(url, { method: "HEAD", signal: AbortSignal.timeout(10_000) }).then(
    () => true,
    () => false
  );

/**
 * After an app update the new migrations run on the PC's copy. One that cannot
 * (it checks rows of companies this PC does not hold) starts the copy again,
 * but only while the cloud can be reached to fill it.
 */
export async function updateLocalDatabase(databaseUrl, cloudUrl, { build = buildLocalDatabase, online = reachable } = {}) {
  try {
    return build(databaseUrl);
  } catch (error) {
    if (!(await online(cloudUrl))) throw error;
    const local = new pg.Client({ connectionString: databaseUrl, ssl: false });
    await local.connect();
    try {
      if (!(await emptyForRebuild(local))) throw error;
    } finally {
      await local.end();
    }
    process.stderr.write(`A database update could not run on this PC's copy; copying again. ${String(error?.stderr ?? error)}\n`);
    return build(databaseUrl);
  }
}
