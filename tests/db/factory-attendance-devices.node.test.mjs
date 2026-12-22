import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { takeCatalogSnapshot } from "../../server/schema/schemaCatalog.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const adminUrl = process.env.MIGRATION_TEST_ADMIN_URL;
const tables = [
  "factory_attendance_devices",
  "factory_attendance_device_people",
  "factory_attendance_scan_events",
  "factory_attendance_shift_days",
];
const relevant = (line) =>
  tables.some((table) => line.includes(`public.${table}`)) || /\tpublic\.fad_.*scope_uidx\t/.test(line);
const manifest = readFileSync(new URL("../../migrations/manifest/schema.tsv", import.meta.url), "utf8")
  .trimEnd()
  .split("\n")
  .filter(relevant);

test("Factory attendance manifest has fail-closed company policies and deduplication", () => {
  for (const table of tables) {
    const row = manifest.find((line) => line.startsWith(`table\tpublic.${table}\t`));
    const definition = JSON.parse(row.split("\t")[2]);
    assert.equal(definition.rls, true);
    assert.equal(definition.forceRls, true);
    assert.ok(
      manifest.some(
        (line) =>
          line.startsWith(`policy\tpublic.${table}.`) &&
          ["using", "check"].every((clause) => {
            const expression = JSON.parse(line.split("\t")[2])[clause];
            return (
              /company_id = \( SELECT erp_current_company_id\(\)/.test(expression) &&
              /company_id = ANY \(\( SELECT erp_authorized_company_ids\(\)/.test(expression)
            );
          })
      )
    );
  }
  assert.ok(manifest.some((line) => line.includes("fase_event_uq") && line.includes("UNIQUE")));
});

test(
  "Factory attendance devices, tenant scope, person mapping and scan deduplication",
  { skip: !adminUrl },
  async () => {
    const database = `factory_att_${randomUUID().replaceAll("-", "")}`;
    const databaseIdentifier = pg.escapeIdentifier(database);
    const admin = new pg.Client({ connectionString: adminUrl, ssl: false });
    const url = new URL(adminUrl);
    url.pathname = `/${database}`;
    let client;
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE ${databaseIdentifier}`);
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
      assert.deepEqual((await takeCatalogSnapshot(client)).filter(relevant), manifest);
      const seed = async (code, type) => {
        const {
          rows: [company],
        } = await client.query("INSERT INTO companies (code,name,company_type) VALUES ($1,$2,$3) RETURNING id", [
          code,
          code,
          type,
        ]);
        const {
          rows: [location],
        } = await client.query("INSERT INTO locations (company_id,code,name) VALUES ($1,$2,$3) RETURNING id", [
          company.id,
          code,
          code,
        ]);
        if (type === "erp") return { company: company.id, location: location.id, type };
        const {
          rows: [worker],
        } = await client.query("INSERT INTO factory_workers (company_id,full_name) VALUES ($1,$2) RETURNING id", [
          company.id,
          code,
        ]);
        const {
          rows: [employee],
        } = await client.query(
          "INSERT INTO employees (company_id,code,first_name,last_name,join_date) VALUES ($1,$2,$3,'test','2026-12-01') RETURNING id",
          [company.id, code, code]
        );
        return { company: company.id, location: location.id, worker: worker.id, employee: employee.id, type };
      };
      const a = await seed("ATT_A", "factory");
      const b = await seed("ATT_B", "factory_v2");
      const erp = await seed("ATT_ERP", "erp");
      const deviceSql =
        "INSERT INTO factory_attendance_devices (company_id,company_type,location_id,serial_number,name,timezone) VALUES ($1,$2,$3,$4,$4,'Asia/Beirut') RETURNING id,enabled";
      const reject = (promise, code) => assert.rejects(promise, (error) => error.code === code);
      await reject(client.query(deviceSql, [erp.company, erp.type, erp.location, "ERP"]), "23514");
      await reject(client.query(deviceSql, [a.company, a.type, b.location, "CROSS"]), "23503");
      const {
        rows: [device],
      } = await client.query(deviceSql, [a.company, a.type, a.location, "TEST001"]);
      assert.equal(device.enabled, false);
      await reject(client.query(deviceSql, [b.company, b.type, b.location, "TEST001"]), "23505");
      await reject(
        client.query("UPDATE factory_attendance_devices SET enabled=true WHERE id=$1", [device.id]),
        "23514"
      );
      const mapSql =
        "INSERT INTO factory_attendance_device_people (company_id,device_id,device_user_id,worker_id,employee_id) VALUES ($1,$2,$3,$4,$5)";
      await reject(client.query(mapSql, [a.company, device.id, "0007", b.worker, null]), "23503");
      await reject(client.query(mapSql, [a.company, device.id, "0007", null, b.employee]), "23503");
      await reject(client.query(mapSql, [a.company, device.id, "0007", null, null]), "23514");
      await reject(client.query(mapSql, [a.company, device.id, "0007", a.worker, a.employee]), "23514");
      await client.query(mapSql, [a.company, device.id, "0007", a.worker, null]);
      await client.query(mapSql, [a.company, device.id, "0008", null, a.employee]);
      await reject(client.query(mapSql, [a.company, device.id, "0007", a.worker, null]), "23505");
      const eventSql =
        "INSERT INTO factory_attendance_scan_events (company_id,device_id,location_id,device_user_id,device_timezone,device_local_at,occurred_at,punch_state,verify_mode) VALUES ($1,$2,$3,$4,'Asia/Beirut',$5,$6,$7,15)";
      const params = [a.company, device.id, a.location, "0007", "2026-12-12 08:00:00", "2026-12-12T06:00:00Z", 0];
      await client.query(eventSql, params);
      await reject(client.query(eventSql, params), "23505");
      await client.query(eventSql, [...params.slice(0, 6), 1]);
      await client.query(eventSql, [a.company, device.id, a.location, "unmapped", ...params.slice(4)]);
      await reject(client.query(eventSql, [b.company, device.id, b.location, ...params.slice(3)]), "23503");
      assert.equal((await client.query("SELECT count(*)::int AS n FROM factory_attendance_scan_events")).rows[0].n, 3);
      const scheduleSql =
        "INSERT INTO factory_attendance_shift_days (company_id,company_type,worker_id,work_date,location_id,timezone,shift_name,day_kind,start_minute,end_minute,created_by) VALUES ($1,$2,$3,'2026-12-12',$4,'Asia/Beirut','Day','work',480,1020,'fixture')";
      await client.query(scheduleSql, [a.company, a.type, a.worker, a.location]);
      await reject(client.query(scheduleSql, [a.company, a.type, b.worker, a.location]), "23503");
      await reject(client.query(scheduleSql, [a.company, a.type, a.worker, a.location]), "23505");
      // Verify RLS using a non-owner role; never test tenant enforcement as superuser.
      const role = pg.escapeIdentifier(`att_test_${randomUUID().replaceAll("-", "")}`);
      await client.query("BEGIN");
      try {
        await client.query(`CREATE ROLE ${role} NOLOGIN NOBYPASSRLS`);
        await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
        await client.query(
          `GRANT SELECT ON factory_attendance_devices, factory_attendance_device_people, factory_attendance_scan_events, factory_attendance_shift_days TO ${role}`
        );
        await client.query(`SET LOCAL ROLE ${role}`);
        await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(b.company)]);
        assert.equal(
          (await client.query("SELECT count(*)::int AS n FROM factory_attendance_scan_events")).rows[0].n,
          0
        );
        await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(a.company)]);
        assert.equal(
          (await client.query("SELECT count(*)::int AS n FROM factory_attendance_scan_events")).rows[0].n,
          3
        );
        assert.equal((await client.query("SELECT count(*)::int AS n FROM factory_attendance_shift_days")).rows[0].n, 1);
        await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(b.company)]);
        assert.equal((await client.query("SELECT count(*)::int AS n FROM factory_attendance_shift_days")).rows[0].n, 0);
      } finally {
        await client.query("ROLLBACK");
      }
    } finally {
      if (client) await client.end();
      await admin.query(`DROP DATABASE IF EXISTS ${databaseIdentifier} WITH (FORCE)`);
      await admin.end();
    }
  }
);
