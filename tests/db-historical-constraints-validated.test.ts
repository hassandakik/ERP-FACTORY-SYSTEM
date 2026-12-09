/**
 * Migration 0062 validates the 24 constraints the baseline added NOT VALID.
 *
 * The first test pins the result on the migrated test database: nothing is
 * left NOT VALID except the recorded exceptions (none today). The other tests
 * re-create the historical state inside a rolled-back transaction (an orphan
 * row seeded with foreign keys off, the constraint re-added NOT VALID), run
 * the migration file, and check what it cleaned up, kept and validated.
 */
import fs from "node:fs";
import path from "node:path";

import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { withRollback } from "./helpers/dbGuardHarness";

const MIGRATION = path.join(process.cwd(), "migrations/0062_validate_historical_constraints.sql");
/** Constraints allowed to remain NOT VALID, with the reason. Keep empty unless reviewed. */
const ALLOWED_NOT_VALID: string[] = [];
/** Created by the offline-sync DBA installer, not by the migrations. */
const EXCLUDED_TABLE = /^factory_edge_/;

async function convalidated(client: PoolClient, table: string, name: string) {
  const { rows } = await client.query(
    "SELECT convalidated FROM pg_constraint WHERE conrelid = $1::regclass AND conname = $2",
    [table, name]
  );
  return rows[0]?.convalidated as boolean | undefined;
}

/** Drop a validated FK and re-add it NOT VALID, as the baseline left it. */
async function makeNotValid(client: PoolClient, table: string, name: string) {
  const { rows } = await client.query(
    "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = $1::regclass AND conname = $2",
    [table, name]
  );
  await client.query(`ALTER TABLE public.${table} DROP CONSTRAINT ${name}`);
  await client.query(`ALTER TABLE public.${table} ADD CONSTRAINT ${name} ${rows[0].def} NOT VALID`);
}

async function runMigration(client: PoolClient) {
  await client.query("SET LOCAL session_replication_role = origin");
  await client.query(fs.readFileSync(MIGRATION, "utf8"));
}

describe("historical NOT VALID constraints", () => {
  it("are all validated on a migrated database", async () => {
    const { rows } = await withRollback((client) =>
      client.query(
        `SELECT t.relname AS table_name, c.conname
           FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
          WHERE NOT c.convalidated AND c.connamespace = 'public'::regnamespace
          ORDER BY 1, 2`
      )
    );
    const remaining = rows
      .filter((row) => !EXCLUDED_TABLE.test(row.table_name))
      .map((row) => `${row.table_name}.${row.conname}`);
    expect(remaining.filter((key) => !ALLOWED_NOT_VALID.includes(key))).toEqual([]);
  });

  it("deletes role rows of deleted users and clears dangling log container ids, then validates", async () => {
    await withRollback(async (client) => {
      await makeNotValid(client, "user_company_roles", "user_company_roles_user_fk");
      await makeNotValid(client, "import_logs", "import_logs_container_id_fkey");
      await client.query("SET LOCAL session_replication_role = replica");
      // Foreign keys are off while seeding, so the company need not exist either.
      const role = await client.query(
        "INSERT INTO user_company_roles (user_id, company_id, role) VALUES ('ghost-user-0062', -62, 'Staff') RETURNING id"
      );
      const log = await client.query(
        "INSERT INTO import_logs (container_id, file_hash, file_name, row_count, status) VALUES (-62, 'h', 'f.xlsx', 1, 'ok') RETURNING id"
      );

      await runMigration(client);

      const roleLeft = await client.query("SELECT 1 FROM user_company_roles WHERE id = $1", [role.rows[0].id]);
      expect(roleLeft.rowCount).toBe(0);
      const logLeft = await client.query("SELECT container_id FROM import_logs WHERE id = $1", [log.rows[0].id]);
      expect(logLeft.rows).toEqual([{ container_id: null }]);
      expect(await convalidated(client, "user_company_roles", "user_company_roles_user_fk")).toBe(true);
      expect(await convalidated(client, "import_logs", "import_logs_container_id_fkey")).toBe(true);
    });
  });

  it("keeps rows it cannot safely repair and leaves only their constraint NOT VALID", async () => {
    await withRollback(async (client) => {
      await makeNotValid(client, "chat_messages", "chat_messages_company_id_fkey");
      await makeNotValid(client, "import_logs", "import_logs_container_id_fkey");
      await client.query("SET LOCAL session_replication_role = replica");
      const message = await client.query(
        "INSERT INTO chat_messages (company_id, content, role, session_id, user_id) VALUES (-62, 'kept', 'user', 's', 'u') RETURNING id"
      );

      await runMigration(client);

      const kept = await client.query("SELECT company_id FROM chat_messages WHERE id = $1", [message.rows[0].id]);
      expect(kept.rows).toEqual([{ company_id: -62 }]);
      expect(await convalidated(client, "chat_messages", "chat_messages_company_id_fkey")).toBe(false);
      expect(await convalidated(client, "import_logs", "import_logs_container_id_fkey")).toBe(true);
    });
  });
});
