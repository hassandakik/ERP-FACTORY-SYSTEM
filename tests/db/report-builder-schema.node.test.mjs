/**
 * Report Builder schema tests. Use only the disposable PostgreSQL migration
 * test server. All records are synthetic; no ERP business records are modified.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import pg from "pg";
import { takeCatalogSnapshot } from "../../server/schema/schemaCatalog.mjs";
import { COMPANY_SCOPE_POLICY } from "../../server/schema/companyScopePolicy.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const manifest = readFileSync(new URL("../../migrations/manifest/schema.tsv", import.meta.url), "utf8")
  .trimEnd()
  .split("\n");
const reportLines = (lines) => lines.filter((line) => /\tpublic\.report_/.test(line));
const expected = reportLines(manifest);
const tables = expected.filter((line) => line.startsWith("table\t")).map((line) => line.split("\t")[1].split(".")[1]);

test("report manifest contains 15 force-RLS tables and scoped primary keys", () => {
  assert.equal(tables.length, 15);
  for (const table of tables) {
    const row = expected.find((line) => line.startsWith(`table\tpublic.${table}\t`));
    const definition = JSON.parse(row.split("\t")[2]);
    assert.equal(definition.rls, true, table);
    assert.equal(definition.forceRls, true, table);
    assert.ok(
      expected.some(
        (line) => line.startsWith(`policy\tpublic.${table}.`) && line.includes(COMPANY_SCOPE_POLICY)
      )
    );
    assert.ok(
      expected.some(
        (line) => line.startsWith(`constraint\tpublic.${table}.`) && line.includes("PRIMARY KEY (company_id,")
      )
    );
  }
});

const adminUrl = process.env.MIGRATION_TEST_ADMIN_URL;

test("fresh migration enforces report integrity, immutability and tenant isolation", { skip: !adminUrl }, async () => {
  const database = `report_schema_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Client({ connectionString: adminUrl, ssl: false });
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  let client;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${database}`);
    const result = spawnSync(process.execPath, ["scripts/db/migrate.mjs", "apply"], {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        DATABASE_URL: url.toString(),
        PGSSLMODE: "disable",
        MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS",
      },
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    client = new pg.Client({ connectionString: url.toString(), ssl: false });
    await client.connect();
    const actual = reportLines(await takeCatalogSnapshot(client));
    const expectedSet = new Set(expected);
    const actualSet = new Set(actual);
    assert.deepEqual(
      {
        missing: expected.filter((line) => !actualSet.has(line)),
        unexpected: actual.filter((line) => !expectedSet.has(line)),
      },
      { missing: [], unexpected: [] },
      "Regenerate the catalog manifest using disposable PostgreSQL if definitions differ"
    );

    await client.query("BEGIN");
    const fail = async (sql, params, code) => {
      await client.query("SAVEPOINT negative_case");
      try {
        await assert.rejects(client.query(sql, params), (error) => error.code === code);
      } finally {
        await client.query("ROLLBACK TO SAVEPOINT negative_case");
        await client.query("RELEASE SAVEPOINT negative_case");
      }
    };
    const a = (
      await client.query("INSERT INTO companies (code, name) VALUES ($1, $2) RETURNING id", [
        "REPORT_TEST_A",
        "Synthetic A",
      ])
    ).rows[0].id;
    const b = (
      await client.query("INSERT INTO companies (code, name) VALUES ($1, $2) RETURNING id", [
        "REPORT_TEST_B",
        "Synthetic B",
      ])
    ).rows[0].id;
    const makeTemplate = async (company) =>
      (
        await client.query(
          "INSERT INTO report_templates (company_id, name, created_by) VALUES ($1, 'Synthetic', 'test') RETURNING id, retention_days",
          [company]
        )
      ).rows[0];
    const ta = await makeTemplate(a);
    const tb = await makeTemplate(b);
    assert.equal(ta.retention_days, 365);
    const versionSql =
      "INSERT INTO report_template_versions (company_id, template_id, version_no, definition, created_by) VALUES ($1,$2,1,'{}','test') RETURNING id";
    await fail(versionSql, [a, tb.id], "23503");
    const version = (await client.query(versionSql, [a, ta.id])).rows[0].id;
    await client.query(
      "UPDATE report_template_versions SET state='published', published_at=now() WHERE company_id=$1 AND id=$2",
      [a, version]
    );
    await fail(
      "UPDATE report_template_versions SET definition='{\"changed\":true}' WHERE company_id=$1 AND id=$2",
      [a, version],
      "23514"
    );
    const schedule = (
      await client.query(
        "INSERT INTO report_schedules (company_id, template_id, version_id, name, timezone, recurrence, principal_user_id, created_by) VALUES ($1,$2,$3,'Synthetic','UTC','{}','test','test') RETURNING id, enabled",
        [a, ta.id, version]
      )
    ).rows[0];
    assert.equal(schedule.enabled, false);
    const runSql =
      "INSERT INTO report_runs (company_id, template_id, version_id, schedule_id, scheduled_for, mode, principal_user_id, cutoff_at, timezone) VALUES ($1,$2,$3,$4,$5,'scheduled','test',$5,'UTC') RETURNING id";
    const p = [a, ta.id, version, schedule.id, "2026-01-01T18:00:00Z"];
    const run = (await client.query(runSql, p)).rows[0].id;
    await fail(runSql, p, "23505");
    await client.query(runSql, [...p.slice(0, 4), "2026-01-01T18:15:00Z"]);
    await fail("UPDATE report_runs SET state='validated' WHERE company_id=$1 AND id=$2", [a, run], "23514");
    const recipient = (
      await client.query(
        "INSERT INTO report_recipients (company_id,name,chat_id,kind,created_by) VALUES ($1,'Synthetic','fake-test-group','group','test') RETURNING id,enabled",
        [a]
      )
    ).rows[0];
    assert.equal(recipient.enabled, false);
    const deliverySql =
      "INSERT INTO report_deliveries (company_id,run_id,recipient_id,chat_id_snapshot) VALUES ($1,$2,$3,'fake-test-group') RETURNING id";
    const delivery = (await client.query(deliverySql, [a, run, recipient.id])).rows[0].id;
    await fail(deliverySql, [a, run, recipient.id], "23505");
    const attemptSql = "INSERT INTO report_delivery_attempts (company_id,delivery_id,attempt_no) VALUES ($1,$2,1)";
    await client.query(attemptSql, [a, delivery]);
    await fail(attemptSql, [a, delivery], "23505");
    const manual = (
      await client.query(
        "INSERT INTO report_manual_input_history (company_id,template_id,input_key,revision,value,effective_at,reason,created_by) VALUES ($1,$2,'budget',1,'{}',now(),'test','test') RETURNING id",
        [a, ta.id]
      )
    ).rows[0].id;
    await fail("DELETE FROM report_manual_input_history WHERE company_id=$1 AND id=$2", [a, manual], "23514");
    const group = (
      await client.query(
        "INSERT INTO report_account_groups (company_id,name,created_by) VALUES ($1,'Synthetic','test') RETURNING id",
        [a]
      )
    ).rows[0].id;
    await client.query(
      "INSERT INTO report_account_group_members (company_id,group_id,source_company_id,account_kind,account_id) VALUES ($1,$2,$3,'ledger',1)",
      [a, group, b]
    );
    const role = `report_probe_${randomUUID().replaceAll("-", "")}`;
    await client.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
    await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${tables.join(", ")} TO ${role}`);
    await client.query(`SET LOCAL ROLE ${role}`);
    const scope = async (company, authorized = "") =>
      client.query(
        "SELECT set_config('app.company_scope_maintenance','off',true), set_config('app.current_company_id',$1,true), set_config('app.authorized_company_ids',$2,true)",
        [String(company), String(authorized)]
      );
    await scope(a);
    assert.deepEqual(
      (await client.query("SELECT id FROM report_templates ORDER BY id")).rows.map((r) => r.id),
      [ta.id]
    );
    assert.equal((await client.query("SELECT id FROM report_account_group_members")).rowCount, 0);
    await fail(
      "INSERT INTO report_templates (company_id,name,created_by) VALUES ($1,'Forbidden','test')",
      [b],
      "42501"
    );
    await scope(a, b);
    assert.equal((await client.query("SELECT id FROM report_account_group_members")).rowCount, 1);
    await scope("");
    await fail("SELECT * FROM report_templates", [], "22023");
    await client.query("ROLLBACK");
  } finally {
    if (client) await client.end();
    await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await admin.end();
  }
});
