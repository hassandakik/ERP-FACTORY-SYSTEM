import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Client } from "pg";

// Only the ephemeral GitHub PostgreSQL service may provision this test database.
// The normal ERP database never receives the connector's private security schema.
export default async function setup(project) {
  const env = process.env;
  if (env.GITHUB_ACTIONS !== "true" || env.NODE_ENV !== "test" || !env.DATABASE_URL) return;
  const url = new URL(env.DATABASE_URL);
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.pathname !== "/heliumdb" ||
    url.search ||
    url.hash
  )
    return;
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  try {
    await admin.query("CREATE DATABASE hmd_backend_ci");
  } finally {
    await admin.end();
  }

  async function cleanup() {
    const owner = new Client({ connectionString: env.DATABASE_URL });
    await owner.connect();
    try {
      await owner.query("DROP DATABASE hmd_backend_ci WITH (FORCE)");
    } finally {
      await owner.end();
    }
  }
  try {
    url.pathname = "/hmd_backend_ci";
    execFileSync(process.execPath, ["scripts/db/migrate.mjs", "apply"], {
      env: { ...env, DATABASE_URL: url.href, MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS" },
      stdio: "inherit",
    });
    const target = new Client({ connectionString: url.href });
    await target.connect();
    try {
      await target.query(readFileSync("node_modules/hmd-system-connector/schema/security-store.sql", "utf8"));
    } finally {
      await target.end();
    }
    project.provide("hmdTestDatabase", url.href);
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
