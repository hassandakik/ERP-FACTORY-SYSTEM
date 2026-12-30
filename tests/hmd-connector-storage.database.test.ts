/**
 * Storage of the AI connector (migration 0130): the same tables the connector
 * package declares, an audit log nobody can rewrite and a single switch.
 */
import { readFileSync } from "node:fs";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";

const PACKAGE_SCHEMA = "node_modules/hmd-system-connector/schema/security-store.sql";
const TABLES = ["hmd_connector_security_records", "hmd_connector_security_audit"];
let client: PoolClient;

beforeAll(async () => {
  client = await pool.connect();
});
afterAll(() => client.release());

/** Runs the work and undoes it, returning the error text when it fails. */
async function attempt(work: () => Promise<unknown>) {
  await client.query("BEGIN");
  try {
    await work();
    return "accepted";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    await client.query("ROLLBACK");
  }
}

async function columns(schema: string) {
  const { rows } = await client.query(
    `SELECT table_name, column_name, data_type, is_nullable, is_identity, column_default
       FROM information_schema.columns
      WHERE table_schema = $1 AND table_name = ANY($2) ORDER BY table_name, ordinal_position`,
    [schema, TABLES]
  );
  return rows;
}

describe("AI connector storage", () => {
  it("has the columns the connector package declares", async () => {
    await client.query("BEGIN");
    try {
      await client.query("CREATE SCHEMA hmd_package_copy; SET LOCAL search_path = hmd_package_copy");
      await client.query(readFileSync(PACKAGE_SCHEMA, "utf8"));
      const declared = await columns("hmd_package_copy");
      expect(declared.length).toBe(8);
      expect(await columns("public")).toEqual(declared);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("accepts only hashed keys and known kinds of record", async () => {
    const insert = (namespace: string, key: string) =>
      attempt(() =>
        client.query(
          "INSERT INTO hmd_connector_security_records (namespace, record_key, payload) VALUES ($1, $2, '{}')",
          [namespace, key]
        )
      );
    expect(await insert("access", "a".repeat(43))).toBe("accepted");
    expect(await insert("access", "short")).toContain("key_check");
    expect(await insert("password", "a".repeat(43))).toContain("namespace_check");
  });

  it("keeps the audit log unchanged once written", async () => {
    const write = () =>
      client.query("INSERT INTO hmd_connector_security_audit (event_payload) VALUES ($1)", [{ event: "test" }]);
    expect(await attempt(write)).toBe("accepted");
    const edit = async () => {
      await write();
      await client.query("UPDATE hmd_connector_security_audit SET event_payload = '{}'");
    };
    const remove = async () => {
      await write();
      await client.query("DELETE FROM hmd_connector_security_audit");
    };
    expect(await attempt(edit)).toContain("cannot be changed");
    expect(await attempt(remove)).toContain("cannot be changed");
  });

  it("has exactly one switch", async () => {
    const { rows } = await client.query("SELECT id, changed_by FROM hmd_connector_switch");
    expect(rows).toEqual([{ id: 1, changed_by: null }]);
    const second = () => client.query("INSERT INTO hmd_connector_switch (id) VALUES (2)");
    expect(await attempt(second)).toContain("one_row_check");
  });
});
