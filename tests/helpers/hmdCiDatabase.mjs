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

  const created = ["hmd_backend_ci"];
  async function cleanup() {
    const owner = new Client({ connectionString: env.DATABASE_URL });
    await owner.connect();
    try {
      if (created.includes("hmd_ci_staging")) await owner.query("DROP DATABASE hmd_ci_staging WITH (FORCE)");
      if (created.includes("hmd_ci_modules")) await owner.query("DROP DATABASE hmd_ci_modules WITH (FORCE)");
      if (created.includes("hmd_ci_periodic")) await owner.query("DROP DATABASE hmd_ci_periodic WITH (FORCE)");
      if (created.includes("hmd_ci_linked")) await owner.query("DROP DATABASE hmd_ci_linked WITH (FORCE)");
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
    // Each committed Properties enrollment locks a different global parent.
    // Clone the empty migrated schema before any suite seeds a company.
    const provisioner = new Client({ connectionString: env.DATABASE_URL });
    await provisioner.connect();
    try {
      const databases = { default: url.href };
      await provisioner.query("CREATE DATABASE hmd_ci_linked TEMPLATE hmd_backend_ci");
      created.push("hmd_ci_linked");
      await provisioner.query("CREATE DATABASE hmd_ci_periodic TEMPLATE hmd_backend_ci");
      created.push("hmd_ci_periodic");
      await provisioner.query("CREATE DATABASE hmd_ci_modules TEMPLATE hmd_backend_ci");
      created.push("hmd_ci_modules");
      // The hosted test service refuses a database that holds any company but its own.
      await provisioner.query("CREATE DATABASE hmd_ci_staging TEMPLATE hmd_backend_ci");
      created.push("hmd_ci_staging");
      for (const [suite, name] of Object.entries({
        "linked-receipt-reversal": "hmd_ci_linked",
        "periodic-reversal": "hmd_ci_periodic",
        modules: "hmd_ci_modules",
        staging: "hmd_ci_staging",
      })) {
        const isolated = new URL(url.href);
        isolated.pathname = "/" + name;
        databases[suite] = isolated.href;
      }
      project.provide("hmdTestDatabases", databases);
    } finally {
      await provisioner.end();
    }
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
