import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = fileURLToPath(new URL("../../", import.meta.url));
const adminUrl = process.env.MIGRATION_TEST_ADMIN_URL;

test("Factory attendance devices, tenant scope, person mapping and scan deduplication", { skip: !adminUrl }, async () => {
  const database = `factory_att_${randomUUID().replaceAll("-", "")}`;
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
      env: { ...process.env, DATABASE_URL: url.toString(), PGSSLMODE: "disable", MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS" },
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    client = new pg.Client({ connectionString: url.toString(), ssl: false });
    await client.connect();
    const seed = async (code, type) => {
      const { rows: [company] } = await client.query("INSERT INTO companies (code,name,company_type) VALUES ($1,$1,$2) RETURNING id", [code, type]);
      const { rows: [location] } = await client.query("INSERT INTO locations (company_id,code,name) VALUES ($1,$2,$2) RETURNING id", [company.id, code]);
      const { rows: [worker] } = await client.query("INSERT INTO factory_workers (company_id,full_name) VALUES ($1,$2) RETURNING id", [company.id, code]);
      return { company: company.id, location: location.id, worker: worker.id, type };
    };
    const a = await seed("ATT_A", "factory");
    const b = await seed("ATT_B", "factory_v2");
    const erp = await seed("ATT_ERP", "erp");
    const deviceSql = "INSERT INTO factory_attendance_devices (company_id,company_type,location_id,serial_number,name,timezone) VALUES ($1,$2,$3,$4,$4,'Asia/Beirut') RETURNING id,enabled";
    const reject = (query, params, code) => assert.rejects(client.query(query, params), (error) => error.code === code);
    await reject(deviceSql, [erp.company, erp.type, erp.location, "ERP"], "23514");
    await reject(deviceSql, [a.company, a.type, b.location, "CROSS"], "23503");
    const { rows: [device] } = await client.query(deviceSql, [a.company, a.type, a.location, "TEST001"]);
    assert.equal(device.enabled, false);
    await reject(deviceSql, [b.company, b.type, b.location, "TEST001"], "23505");
    await reject("UPDATE factory_attendance_devices SET enabled=true WHERE id=$1", [device.id], "23514");
    const mapSql = "INSERT INTO factory_attendance_device_people (company_id,device_id,device_user_id,worker_id) VALUES ($1,$2,$3,$4)";
    await reject(mapSql, [a.company, device.id, "0007", b.worker], "23503");
    await reject(mapSql, [a.company, device.id, "0007", null], "23514");
    await client.query(mapSql, [a.company, device.id, "0007", a.worker]);
    await reject(mapSql, [a.company, device.id, "0007", a.worker], "23505");
    const eventSql = "INSERT INTO factory_attendance_scan_events (company_id,device_id,location_id,device_user_id,device_timezone,device_local_at,occurred_at,punch_state,verify_mode) VALUES ($1,$2,$3,$4,'Asia/Beirut',$5,$6,$7,15)";
    const params = [a.company, device.id, a.location, "0007", "2026-12-12 08:00:00", "2026-12-12T06:00:00Z", 0];
    await client.query(eventSql, params);
    await reject(eventSql, params, "23505");
    await client.query(eventSql, [...params.slice(0, 6), 1]);
    await client.query(eventSql, [a.company, device.id, a.location, "unmapped", ...params.slice(4)]);
    await reject(eventSql, [b.company, device.id, b.location, ...params.slice(3)], "23503");
    assert.equal((await client.query("SELECT count(*)::int AS n FROM factory_attendance_scan_events")).rows[0].n, 3);
    // Verify RLS using a non-owner role; never test tenant enforcement as superuser.
    const role = `att_test_${randomUUID().replaceAll("-", "")}`;
    await client.query("BEGIN");
    try {
      await client.query(`CREATE ROLE ${role} NOLOGIN NOBYPASSRLS`);
      await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
      await client.query(`GRANT SELECT ON factory_attendance_devices, factory_attendance_device_people, factory_attendance_scan_events TO ${role}`);
      await client.query(`SET LOCAL ROLE ${role}`);
      await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(b.company)]);
      assert.equal((await client.query("SELECT count(*)::int AS n FROM factory_attendance_scan_events")).rows[0].n, 0);
      await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(a.company)]);
      assert.equal((await client.query("SELECT count(*)::int AS n FROM factory_attendance_scan_events")).rows[0].n, 3);
    } finally {
      await client.query("ROLLBACK");
    }
  } finally {
    if (client) await client.end();
    await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await admin.end();
  }
});
