#!/usr/bin/env node

/**
 * Adds the performance baseline data to the existing disposable browser fixture.
 * Required environment is the same as prepare-browser-smoke-fixture.mjs.
 * This is repeatable and only accepts a migrated loopback database in test mode.
 */
import assert from "node:assert/strict";
import pg from "pg";

const database = new URL(process.env.DATABASE_URL || "invalid");
assert.equal(process.env.NODE_ENV, "test", "NODE_ENV must be test");
const loopbackHosts = new Set(["127.0.0.1", "localhost"]);
assert.ok(loopbackHosts.has(database.hostname), "A loopback database is required");
assert.ok(
  ![...database.searchParams.keys()].some((key) => ["host", "hostaddr"].includes(key.toLowerCase())),
  "Database hostname query overrides are unsupported"
);
const effectiveHost = new pg.Client({ connectionString: database.href }).connectionParameters.host;
assert.ok(loopbackHosts.has(effectiveHost), "The PostgreSQL client must resolve a loopback hostname");

// Reuse its guarded sign-in user, companies and Developer role fixture.
await import("./prepare-browser-smoke-fixture.mjs");

const pool = new pg.Pool({ connectionString: database.href });
const connection = await pool.connect();
try {
  await connection.query("BEGIN");
  await connection.query(`
    INSERT INTO factory_workers(company_id, full_name, employee_code, active)
    SELECT c.id, 'P1 Worker ' || n, 'P1W' || n, true
    FROM companies c CROSS JOIN generate_series(1,12) n
    WHERE c.code = 'PHASE9-FACTORY'
      AND NOT EXISTS (
        SELECT 1 FROM factory_workers w
        WHERE w.company_id = c.id AND w.employee_code = 'P1W' || n
      );

    INSERT INTO factory_bale_products(company_id, code, article_code, name, production_price)
    SELECT c.id, 'P1P' || n, 'PH1-' || n, 'Phase 1 Product ' || n, 1
    FROM companies c CROSS JOIN generate_series(1,12) n
    WHERE c.code = 'PHASE9-FACTORY'
      AND NOT EXISTS (
        SELECT 1 FROM factory_bale_products p
        WHERE p.company_id = c.id AND p.code = 'P1P' || n
      );

    INSERT INTO factory_bales(
      company_id, reference_number, product_id, article_code,
      weight_kg, stock_entry_date, status, finalized_by
    )
    SELECT p.company_id, 'PH1D' || day.n || '-' || w.employee_code || '-' || p.code || '-' || b.n,
      p.id, p.article_code, 55, date '2026-11-09' + day.n, 'IN_STOCK', w.id
    FROM factory_bale_products p
    JOIN factory_workers w ON w.company_id = p.company_id
    JOIN companies c ON c.id = p.company_id
    CROSS JOIN generate_series(0,1) day(n)
    CROSS JOIN generate_series(1,3) b(n)
    WHERE c.code = 'PHASE9-FACTORY' AND p.code LIKE 'P1P%' AND w.employee_code LIKE 'P1W%'
      AND NOT EXISTS (
        SELECT 1 FROM factory_bales existing
        WHERE existing.company_id = c.id
          AND existing.reference_number = 'PH1D' || day.n || '-' || w.employee_code || '-' || p.code || '-' || b.n
      );
  `);
  const counts = (
    await connection.query(`
    SELECT count(*)::int AS bales, count(distinct b.finalized_by)::int AS workers,
      count(distinct b.product_id)::int AS products, count(distinct b.stock_entry_date)::int AS days
    FROM factory_bales b JOIN companies c ON b.company_id = c.id
    WHERE c.code = 'PHASE9-FACTORY' AND b.reference_number LIKE 'PH1D%'
  `)
  ).rows[0];
  assert.deepEqual(counts, { bales: 864, workers: 12, products: 12, days: 2 });
  await connection.query("COMMIT");
  await connection.query("ANALYZE factory_bales");
  await connection.query("ANALYZE factory_workers");
  await connection.query("ANALYZE factory_bale_products");
  console.log(JSON.stringify({ status: "performance-fixture-ready", ...counts }));
} catch (error) {
  await connection.query("ROLLBACK");
  throw error;
} finally {
  connection.release();
  await pool.end();
}
