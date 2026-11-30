import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = fileURLToPath(new URL("../../", import.meta.url));
const adminUrl = process.env.MIGRATION_TEST_ADMIN_URL;
const masterSql = `INSERT INTO factory_master_bales
  (company_id, product_id, location_id, original_weight_kg, business_date, created_by)
  VALUES ($1,$2,$3,$4,'2026-11-28','test') RETURNING id, reference_number`;
const sackSql = `INSERT INTO factory_ref_sacs
  (company_id,master_bale_id,weight_kg,selling_price,created_by)
  VALUES ($1,$2,$3,$4,'test') RETURNING id, reference_number, currency_code`;

test(
  "master bale and REF SAC weight, identity, tenant and concurrent allocation invariants",
  {
    skip: !adminUrl,
  },
  async () => {
    const database = `master_bale_${randomUUID().replaceAll("-", "")}`;
    const admin = new pg.Client({ connectionString: adminUrl, ssl: false });
    await admin.connect();
    const url = new URL(adminUrl);
    url.pathname = `/${database}`;
    const clients = [];
    const connect = async () => {
      const client = new pg.Client({ connectionString: url.toString(), ssl: false });
      clients.push(client);
      await client.connect();
      return client;
    };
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
      const client = await connect();
      const seed = async (code, type = "factory") => {
        const {
          rows: [company],
        } = await client.query("INSERT INTO companies (code,name,company_type) VALUES ($1,$2,$3) RETURNING id", [
          code,
          code,
          type,
        ]);
        const {
          rows: [product],
        } = await client.query(
          "INSERT INTO factory_bale_products (company_id,code,name) VALUES ($1,$2,$3) RETURNING id",
          [company.id, code, code]
        );
        const {
          rows: [location],
        } = await client.query("INSERT INTO locations (company_id,code,name) VALUES ($1,$2,$3) RETURNING id", [
          company.id,
          code,
          code,
        ]);
        return [company.id, product.id, location.id];
      };
      const a = await seed("MASTER_A");
      const b = await seed("MASTER_B", "factory_v2");
      const erp = await seed("MASTER_ERP", "erp");
      const reject = (db, query, params, code) =>
        assert.rejects(db.query(query, params), (error) => error.code === code);
      await reject(client, masterSql, [...erp, "100"], "23514");
      await reject(client, masterSql, [a[0], b[1], a[2], "100"], "23503");
      await reject(client, masterSql, [a[0], a[1], b[2], "100"], "23503");
      await reject(client, masterSql, [...a, "0"], "23514");
      await reject(client, masterSql, [...a, "NaN"], "23514");

      const {
        rows: [master],
      } = await client.query(masterSql, [...a, "100"]);
      assert.equal(master.reference_number, `MB-${master.id}`);
      const params = [a[0], master.id];
      await reject(client, sackSql, [b[0], master.id, "20", "10"], "23503");
      await reject(client, sackSql, [...params, "0", "10"], "23514");
      await reject(client, sackSql, [...params, "NaN", "10"], "23514");
      await reject(client, sackSql, [...params, "20", "-1"], "23514");
      await reject(client, sackSql, [...params, "20", "NaN"], "23514");
      const {
        rows: [one],
      } = await client.query(sackSql, [...params, "20.125", "50"]);
      assert.equal(one.reference_number, `REFSAC-${one.id}`);
      assert.equal(one.currency_code, "USD");
      const {
        rows: [two],
      } = await client.query(sackSql, [...params, "79.875", "70"]);
      assert.notEqual(one.reference_number, two.reference_number);
      await reject(client, sackSql, [...params, "0.001", "1"], "23514");
      await reject(client, "UPDATE factory_ref_sacs SET weight_kg=1 WHERE id=$1", [one.id], "23514");
      await reject(client, "DELETE FROM factory_ref_sacs WHERE id=$1", [one.id], "23514");
      await reject(client, "UPDATE factory_master_bales SET original_weight_kg=200 WHERE id=$1", [master.id], "23514");
      await client.query("UPDATE factory_ref_sacs SET selling_price=55 WHERE id=$1", [one.id]);
      await client.query("UPDATE factory_ref_sacs SET voided_at=now(),voided_by='test' WHERE id=$1", [one.id]);
      await reject(client, "UPDATE factory_ref_sacs SET voided_at=NULL,voided_by=NULL WHERE id=$1", [one.id], "23514");
      await client.query(sackSql, [...params, "20.125", "55"]);
      const {
        rows: [balance],
      } = await client.query(
        `SELECT m.original_weight_kg - COALESCE(SUM(s.weight_kg),0) AS remaining
       FROM factory_master_bales m LEFT JOIN factory_ref_sacs s
       ON s.company_id=m.company_id AND s.master_bale_id=m.id AND s.voided_at IS NULL
       WHERE m.id=$1 GROUP BY m.id`,
        [master.id]
      );
      assert.equal(balance.remaining, "0.000");

      // A multi-row insert is an all-or-nothing allocation, not one commit per sack.
      const {
        rows: [batch],
      } = await client.query(masterSql, [...a, "100"]);
      const batchSql =
        "INSERT INTO factory_ref_sacs (company_id,master_bale_id,weight_kg,selling_price,created_by) VALUES ($1,$2,$3,$4,'test'),($1,$2,$5,$6,'test') RETURNING reference_number";
      await reject(client, batchSql, [a[0], batch.id, "60", "10", "41", "20"], "23514");
      assert.equal(
        (await client.query("SELECT id FROM factory_ref_sacs WHERE master_bale_id=$1", [batch.id])).rowCount,
        0
      );
      const batchResult = await client.query(batchSql, [a[0], batch.id, "60.125", "10", "39.875", "20"]);
      assert.equal(batchResult.rowCount, 2);
      assert.notEqual(batchResult.rows[0].reference_number, batchResult.rows[1].reference_number);
      await reject(client, sackSql, [a[0], batch.id, "0.001", "1"], "23514");

      // Phase 5: actual POS identity and sale snapshot, immutable while sold.
      const {
        rows: [posMaster],
      } = await client.query(masterSql, [...a, "100"]);
      const {
        rows: [posSack],
      } = await client.query(sackSql, [a[0], posMaster.id, "25.125", "80"]);
      const saleSql =
        "INSERT INTO factory_pos_sales (company_id,sale_number,tx_date,location_id,total_amount,has_ref_sacs) VALUES ($1,$2,'2026-11-28',$3,80,true) RETURNING id";
      const {
        rows: [sale],
      } = await client.query(saleSql, [a[0], "FPOS-REFSAC-TEST", a[2]]);
      await reject(client, "UPDATE factory_ref_sacs SET sold_sale_id=$1 WHERE id=$2", [sale.id, posSack.id], "23514");
      await client.query(
        "INSERT INTO factory_pos_sale_items (company_id,sale_id,product_id,product_name,quantity,unit_price,total_amount,ref_sac_reference,ref_sac_weight_kg) VALUES ($1,$2,$3,'Synthetic',1,80,80,$4,25.125)",
        [a[0], sale.id, a[1], posSack.reference_number]
      );
      await client.query("UPDATE factory_ref_sacs SET sold_sale_id=$1 WHERE id=$2", [sale.id, posSack.id]);
      await reject(client, "UPDATE factory_ref_sacs SET selling_price=90 WHERE id=$1", [posSack.id], "23514");
      await reject(
        client,
        "UPDATE factory_ref_sacs SET voided_at=now(),voided_by='test' WHERE id=$1",
        [posSack.id],
        "23514"
      );
      await reject(client, "UPDATE factory_ref_sacs SET sold_sale_id=NULL WHERE id=$1", [posSack.id], "23514");
      await reject(
        client,
        "INSERT INTO pending_barcodes(company_id,barcode) VALUES ($1,$2)",
        [a[0], posSack.reference_number.toLowerCase().replace("-", " _ ")],
        "23514"
      );
      await client.query("UPDATE factory_pos_sales SET status='VOIDED' WHERE id=$1", [sale.id]);
      await client.query("UPDATE factory_ref_sacs SET sold_sale_id=NULL WHERE id=$1", [posSack.id]);
      const {
        rows: [restored],
      } = await client.query("SELECT sold_sale_id,weight_kg,voided_at FROM factory_ref_sacs WHERE id=$1", [posSack.id]);
      assert.equal(restored.sold_sale_id, null);
      assert.equal(restored.weight_kg, "25.125");
      assert.equal(restored.voided_at, null);
      const {
        rows: [history],
      } = await client.query(
        "SELECT ref_sac_reference,ref_sac_weight_kg FROM factory_pos_sale_items WHERE sale_id=$1",
        [sale.id]
      );
      assert.equal(history.ref_sac_reference, posSack.reference_number);
      assert.equal(history.ref_sac_weight_kg, "25.125");

      const {
        rows: [race],
      } = await client.query(masterSql, [...a, "100"]);
      const other = await connect();
      await Promise.all([client.query("SET statement_timeout='10s'"), other.query("SET statement_timeout='10s'")]);
      const competing = await Promise.allSettled([
        client.query(sackSql, [a[0], race.id, "60", "100"]),
        other.query(sackSql, [a[0], race.id, "60", "100"]),
      ]);
      assert.equal(competing.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(competing.find((r) => r.status === "rejected").reason.code, "23514");
      const {
        rows: [raceCount],
      } = await client.query("SELECT count(*)::int AS count FROM factory_ref_sacs WHERE master_bale_id=$1", [race.id]);
      assert.equal(raceCount.count, 1);

      const {
        rows: [foreignMaster],
      } = await client.query(masterSql, [...b, "100"]);
      await client.query(sackSql, [b[0], foreignMaster.id, "50", "10"]);
      await client.query("BEGIN");
      try {
        const role = `master_probe_${randomUUID().replaceAll("-", "")}`;
        await client.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
        await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
        await client.query(`GRANT SELECT ON factory_master_bales,factory_ref_sacs TO ${role}`);
        await client.query(`SET LOCAL ROLE ${role}`);
        await client.query(
          "SELECT set_config('app.company_scope_maintenance','off',true), set_config('app.current_company_id',$1,true), set_config('app.authorized_company_ids','',true)",
          [String(a[0])]
        );
        assert.equal(
          (await client.query("SELECT * FROM factory_master_bales WHERE id=$1", [foreignMaster.id])).rowCount,
          0
        );
        assert.equal((await client.query("SELECT * FROM factory_ref_sacs WHERE company_id=$1", [b[0]])).rowCount, 0);
        assert.equal((await client.query("SELECT * FROM factory_master_bales WHERE id=$1", [master.id])).rowCount, 1);
      } finally {
        await client.query("ROLLBACK");
      }
    } finally {
      await Promise.allSettled(clients.map((client) => client.end()));
      await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
      await admin.end();
    }
  }
);
