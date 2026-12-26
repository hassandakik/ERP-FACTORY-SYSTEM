/**
 * Audit item 4.4: the worker and product masters over the ERP and Factory forks
 * (migrations 0113 and 0114, docs/engineering/single-masters.md), on real PostgreSQL.
 *
 *   - the documented reconciliation queries return no rows after inserts,
 *     updates, soft deletes, deletes, bulk updates and a re-run backfill, and
 *     do return a row when a master is missing or stale;
 *   - the triggers never make a fork write fail: restricted roles, a role with
 *     no grant on the masters, long text and empty columns.
 */
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { mastersReconciliationSql, readMigration } from "./helpers/singleMastersDoc";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "wpmaster";
let ctx: TestContext;

type Queryable = Pick<PoolClient, "query">;

const FORKS = ["employees", "factory_workers", "stock_items", "factory_bale_products"] as const;
type Fork = (typeof FORKS)[number];

const MASTER: Record<Fork, "worker_masters" | "product_masters"> = {
  employees: "worker_masters",
  factory_workers: "worker_masters",
  stock_items: "product_masters",
  factory_bale_products: "product_masters",
};

const MASTER_OF: Record<Fork, string> = {
  employees: `SELECT *, xmin::text AS version FROM worker_masters WHERE erp_employee_id = $1`,
  factory_workers: `SELECT *, xmin::text AS version FROM worker_masters WHERE factory_worker_id = $1`,
  stock_items: `SELECT *, xmin::text AS version FROM product_masters WHERE stock_item_id = $1`,
  factory_bale_products: `SELECT *, xmin::text AS version FROM product_masters WHERE factory_bale_product_id = $1`,
};

const INSERT: Record<Fork, string> = {
  employees: `INSERT INTO employees (company_id, code, first_name, last_name, phone, department, join_date)
              VALUES ($1, $2, 'Joe', ' Tembo ', '555-1', 'Shop', '2026-02-03') RETURNING id`,
  factory_workers: `INSERT INTO factory_workers (company_id, employee_code, full_name, phone1, department, date_joined)
                    VALUES ($1, $2, 'Mary Phiri', '555-2', 'Sorting', '2026-03-04') RETURNING id`,
  stock_items: `INSERT INTO stock_items (company_id, code, name, uom, selling_price)
                VALUES ($1, $2, 'Mixed shirts', 'PCS', '12.50') RETURNING id`,
  factory_bale_products: `INSERT INTO factory_bale_products
                            (company_id, code, article_code, name, name_ar, name_fr, selling_price)
                          VALUES ($1, $2, $2 || '-A', 'Jeans', 'جينز', 'Jean', '99.75') RETURNING id`,
};

const RENAME: Record<Fork, string> = {
  employees: `UPDATE employees SET last_name = $2 WHERE id = $1`,
  factory_workers: `UPDATE factory_workers SET full_name = $2 WHERE id = $1`,
  stock_items: `UPDATE stock_items SET name = $2 WHERE id = $1`,
  factory_bale_products: `UPDATE factory_bale_products SET name = $2 WHERE id = $1`,
};

let sequence = 0;
async function insertFork(db: Queryable, fork: Fork): Promise<number> {
  const { rows } = await db.query(INSERT[fork], [ctx.companyId, `${TEST_PREFIX}-${++sequence}`]);
  return rows[0].id;
}

async function masterOf(db: Queryable, fork: Fork, id: number) {
  const { rows } = await db.query(MASTER_OF[fork], [id]);
  return rows;
}

/** Rows the documented queries report, over every company in the database. */
async function mismatches(db: Queryable = pool) {
  const found = [];
  for (const master of ["worker_masters", "product_masters"] as const)
    found.push(...(await db.query(mastersReconciliationSql(master))).rows);
  return found;
}

/** Runs `work` in a transaction that is always rolled back. */
async function rolledBack(work: (client: PoolClient) => Promise<void>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await work(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function actAs(client: PoolClient, role: string, maintenance: boolean) {
  await client.query(
    `SELECT set_config('app.company_scope_maintenance', $1, true),
            set_config('app.current_company_id', $2, true),
            set_config('app.authorized_company_ids', '', true),
            set_config('role', $3, true)`,
    [maintenance ? "on" : "off", maintenance ? "" : String(ctx.companyId), role]
  );
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
}, 120000);

afterAll(async () => {
  for (const fork of ["factory_workers", "factory_bale_products"])
    await pool.query(`DELETE FROM ${fork} WHERE company_id = $1`, [ctx.companyId]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("worker and product master sync", () => {
  it("creates one master per new fork row with the shared fields", async () => {
    const common = { company_id: ctx.companyId, is_active: true, deleted_at: null };
    const expected: Record<Fork, Record<string, unknown>> = {
      employees: { source_kind: "erp", display_name: "Joe  Tembo ", phone: "555-1", department: "Shop" },
      factory_workers: { source_kind: "factory", display_name: "Mary Phiri", phone: "555-2", department: "Sorting" },
      stock_items: { source_kind: "erp", unit_kind: "item", name: "Mixed shirts", selling_price: "12.50" },
      factory_bale_products: {
        source_kind: "factory",
        unit_kind: "bale",
        name: "Jeans",
        name_ar: "جينز",
        name_fr: "Jean",
        selling_price: "99.75",
      },
    };
    for (const fork of FORKS) {
      const masters = await masterOf(pool, fork, await insertFork(pool, fork));
      expect(masters, fork).toHaveLength(1);
      expect(masters[0], fork).toMatchObject({ ...common, ...expected[fork] });
    }
    expect(await mismatches()).toEqual([]);
  });

  it("follows updates, soft deletes and restores", async () => {
    for (const fork of FORKS) {
      const id = await insertFork(pool, fork);
      await pool.query(RENAME[fork], [id, "Renamed"]);
      await pool.query(`UPDATE ${fork} SET active = false WHERE id = $1`, [id]);
      if (fork !== "factory_workers") await pool.query(`UPDATE ${fork} SET deleted_at = now() WHERE id = $1`, [id]);
      expect(await mismatches(), fork).toEqual([]);
      const [master] = await masterOf(pool, fork, id);
      expect(master.display_name ?? master.name).toMatch(/Renamed$/);
      expect(master.is_active).toBe(false);
      expect(master.deleted_at === null).toBe(fork === "factory_workers");
      await pool.query(`UPDATE ${fork} SET active = true WHERE id = $1`, [id]);
      if (fork !== "factory_workers") await pool.query(`UPDATE ${fork} SET deleted_at = NULL WHERE id = $1`, [id]);
      expect(await mismatches(), fork).toEqual([]);
    }
  });

  it("follows every other shared column", async () => {
    // One column at a time: each must wake the trigger on its own.
    const changes = {
      "employees.code": `UPDATE employees SET code = code || 'X' WHERE id = $1`,
      "employees.first_name": `UPDATE employees SET first_name = 'Jo' WHERE id = $1`,
      "employees.phone": `UPDATE employees SET phone = NULL WHERE id = $1`,
      "employees.department": `UPDATE employees SET department = 'Yard' WHERE id = $1`,
      "employees.join_date": `UPDATE employees SET join_date = '2026-05-06' WHERE id = $1`,
      "factory_workers.employee_code": `UPDATE factory_workers SET employee_code = NULL WHERE id = $1`,
      "factory_workers.phone1": `UPDATE factory_workers SET phone1 = '9' WHERE id = $1`,
      "factory_workers.department": `UPDATE factory_workers SET department = NULL WHERE id = $1`,
      "factory_workers.date_joined": `UPDATE factory_workers SET date_joined = NULL WHERE id = $1`,
      "stock_items.code": `UPDATE stock_items SET code = code || 'X' WHERE id = $1`,
      "stock_items.selling_price": `UPDATE stock_items SET selling_price = NULL WHERE id = $1`,
      "factory_bale_products.code": `UPDATE factory_bale_products SET code = code || 'X' WHERE id = $1`,
      "factory_bale_products.article_code": `UPDATE factory_bale_products SET article_code = NULL WHERE id = $1`,
      "factory_bale_products.name_ar": `UPDATE factory_bale_products SET name_ar = NULL WHERE id = $1`,
      "factory_bale_products.name_fr": `UPDATE factory_bale_products SET name_fr = 'Autre' WHERE id = $1`,
      "factory_bale_products.selling_price": `UPDATE factory_bale_products SET selling_price = 7 WHERE id = $1`,
    };
    for (const change of Object.keys(changes) as Array<keyof typeof changes>)
      await rolledBack(async (client) => {
        const table = change.split(".")[0] as Fork;
        const id = await insertFork(client, table);
        const [before] = await masterOf(client, table, id);
        await client.query(changes[change], [id]);
        const [after] = await masterOf(client, table, id);
        expect({ ...after, updated_at: before.updated_at }, change).not.toEqual(before);
        expect(await mismatches(client), change).toEqual([]);
      });
  });

  it("does not touch the master when no shared column changes", async () => {
    const changes: Record<Fork, string> = {
      employees: `UPDATE employees SET current_balance = 5, monthly_salary = 9 WHERE id = $1`,
      factory_workers: `UPDATE factory_workers SET hourly_rate = 5, base_salary = 9 WHERE id = $1`,
      stock_items: `UPDATE stock_items SET reorder_level = 5 WHERE id = $1`,
      factory_bale_products: `UPDATE factory_bale_products SET production_price = 5, updated_at = now() WHERE id = $1`,
    };
    for (const fork of FORKS) {
      const id = await insertFork(pool, fork);
      const before = await masterOf(pool, fork, id);
      await pool.query(changes[fork], [id]);
      expect(await masterOf(pool, fork, id), fork).toEqual(before);
    }
  });

  it("removes the master with its fork row", async () => {
    for (const fork of FORKS) {
      const id = await insertFork(pool, fork);
      await pool.query(`DELETE FROM ${fork} WHERE id = $1`, [id]);
      expect(await masterOf(pool, fork, id), fork).toEqual([]);
    }
    expect(await mismatches()).toEqual([]);
  });

  it("keeps thousands of rows in step in one statement", () =>
    rolledBack(async (client) => {
      await client.query(
        `INSERT INTO stock_items (company_id, code, name, uom)
         SELECT $1, 'BULK' || n, 'Bulk ' || n, 'PCS' FROM generate_series(1, 5000) n`,
        [ctx.companyId]
      );
      const updated = await client.query(
        `UPDATE stock_items SET selling_price = 3, name = name || '!' WHERE company_id = $1 AND code LIKE 'BULK%'`,
        [ctx.companyId]
      );
      expect(updated.rowCount).toBe(5000);
      expect(await mismatches(client)).toEqual([]);
    }));
});

describe("the migration backfill", () => {
  it("restores missing and stale masters, without duplicates, and leaves right ones alone", async () => {
    const loseMaster: Record<Fork, string> = {
      employees: `DELETE FROM worker_masters WHERE erp_employee_id = $1`,
      factory_workers: `DELETE FROM worker_masters WHERE factory_worker_id = $1`,
      stock_items: `DELETE FROM product_masters WHERE stock_item_id = $1`,
      factory_bale_products: `DELETE FROM product_masters WHERE factory_bale_product_id = $1`,
    };
    const spoilMaster: Record<Fork, string> = {
      employees: `UPDATE worker_masters SET is_active = false WHERE erp_employee_id = $1`,
      factory_workers: `UPDATE worker_masters SET is_active = false WHERE factory_worker_id = $1`,
      stock_items: `UPDATE product_masters SET is_active = false WHERE stock_item_id = $1`,
      factory_bale_products: `UPDATE product_masters SET is_active = false WHERE factory_bale_product_id = $1`,
    };
    for (const fork of FORKS) {
      const missing = await insertFork(pool, fork);
      const stale = await insertFork(pool, fork);
      const right = await insertFork(pool, fork);
      await pool.query(loseMaster[fork], [missing]);
      await pool.query(spoilMaster[fork], [stale]);
      const untouched = await masterOf(pool, fork, right);
      expect((await mismatches()).map((row) => row.id).sort(), fork).toEqual([missing, stale].sort());

      const migration = readMigration(
        MASTER[fork] === "worker_masters" ? "0113_worker_masters" : "0114_product_masters"
      );
      await pool.query(migration);
      await pool.query(migration);
      expect(await mismatches(), fork).toEqual([]);
      expect(await masterOf(pool, fork, missing), fork).toHaveLength(1);
      expect(await masterOf(pool, fork, right), fork).toEqual(untouched);
    }
  });
});

describe("a fork write never fails because of its master", () => {
  it("when the id of a fork row changes", () =>
    rolledBack(async (client) => {
      const renumber: Record<Fork, string> = {
        employees: `UPDATE employees SET id = $2 WHERE id = $1`,
        factory_workers: `UPDATE factory_workers SET id = $2 WHERE id = $1`,
        stock_items: `UPDATE stock_items SET id = $2 WHERE id = $1`,
        factory_bale_products: `UPDATE factory_bale_products SET id = $2 WHERE id = $1`,
      };
      const renumberAndRename: Record<Fork, string> = {
        employees: `UPDATE employees SET id = $2, last_name = 'Moved' WHERE id = $1`,
        factory_workers: `UPDATE factory_workers SET id = $2, full_name = 'Moved' WHERE id = $1`,
        stock_items: `UPDATE stock_items SET id = $2, name = 'Moved' WHERE id = $1`,
        factory_bale_products: `UPDATE factory_bale_products SET id = $2, name = 'Moved' WHERE id = $1`,
      };
      for (const fork of FORKS) {
        const id = await insertFork(client, fork);
        const [before] = await masterOf(client, fork, id);
        await client.query(renumber[fork], [id, 2_000_000_001]);
        await client.query(renumberAndRename[fork], [2_000_000_001, 2_000_000_002]);
        const moved = await masterOf(client, fork, 2_000_000_002);
        expect(
          moved.map((row) => row.id),
          fork
        ).toEqual([before.id]);
        expect(await masterOf(client, fork, id), fork).toEqual([]);
      }
      expect(await mismatches(client)).toEqual([]);
    }));

  /** Every kind of write, on all four forks, under the current role. */
  async function writeForks(client: PoolClient) {
    const ids = {} as Record<Fork, number>;
    for (const fork of FORKS) {
      ids[fork] = await insertFork(client, fork);
      await client.query(RENAME[fork], [ids[fork], "By role"]);
      const removed = await insertFork(client, fork);
      const result = await client.query(`DELETE FROM ${fork} WHERE id = $1`, [removed]);
      expect(result.rowCount).toBe(1);
    }
    return ids;
  }

  async function expectSynced(client: PoolClient, ids: Record<Fork, number>) {
    await client.query("RESET ROLE");
    await client.query("SELECT set_config('app.company_scope_maintenance', 'on', true)");
    for (const fork of FORKS) expect(await masterOf(client, fork, ids[fork]), fork).toHaveLength(1);
    expect(await mismatches(client)).toEqual([]);
  }

  it.each([
    ["its company scope", false],
    ["the maintenance scope", true],
  ])("under the restricted runtime role with %s", (_name, maintenance) =>
    rolledBack(async (client) => {
      await actAs(client, "erp_app", maintenance);
      await expectSynced(client, await writeForks(client));
    })
  );

  it("under a role that has no grant on the masters", () =>
    rolledBack(async (client) => {
      await client.query("CREATE ROLE wpmaster_no_grant NOLOGIN");
      await client.query("GRANT USAGE ON SCHEMA public TO wpmaster_no_grant");
      await client.query("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wpmaster_no_grant");
      await client.query("GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO wpmaster_no_grant");
      await client.query("REVOKE ALL ON worker_masters, product_masters FROM wpmaster_no_grant");
      await client.query("REVOKE ALL ON worker_masters_id_seq, product_masters_id_seq FROM wpmaster_no_grant");
      await actAs(client, "wpmaster_no_grant", false);
      await expectSynced(client, await writeForks(client));
    }));

  it("with very long text", () =>
    rolledBack(async (client) => {
      const long = "n".repeat(100_000);
      for (const fork of ["employees", "stock_items", "factory_bale_products"] as const) {
        await client.query(RENAME[fork], [await insertFork(client, fork), long]);
      }
      expect(await mismatches(client)).toEqual([]);
    }));

  it("with empty columns the forks forbid today", () =>
    rolledBack(async (client) => {
      const empty: Record<Fork, string> = {
        employees: "code = NULL, first_name = NULL, last_name = NULL, active = NULL, created_at = NULL",
        factory_workers: "full_name = NULL, active = NULL, created_at = NULL",
        stock_items: "code = NULL, name = NULL, active = NULL, created_at = NULL",
        factory_bale_products: "code = NULL, name = NULL, active = NULL, created_at = NULL",
      };
      for (const fork of FORKS) {
        const id = await insertFork(client, fork);
        const kind = fork === "employees" || fork === "stock_items" ? "erp" : "factory";
        // A copy without NOT NULL, so the real table needs no exclusive lock.
        await client.query(`CREATE TEMP TABLE loose_${fork} ON COMMIT DROP AS SELECT * FROM ${fork} WHERE false`);
        await client.query(`INSERT INTO loose_${fork} SELECT * FROM ${fork} WHERE id = $1`, [id]);
        await client.query(
          `CREATE TRIGGER loose AFTER UPDATE ON loose_${fork} FOR EACH ROW
             EXECUTE FUNCTION public.${MASTER[fork]}_sync_${kind}()`
        );
        await client.query(`UPDATE loose_${fork} SET ${empty[fork]}`);
        const [master] = await masterOf(client, fork, id);
        expect((master.display_name ?? master.name).trim(), fork).toBe("");
        expect(master.is_active, fork).toBe(true);
        await client.query(`UPDATE loose_${fork} SET company_id = NULL, active = false`);
        expect((await masterOf(client, fork, id))[0], fork).toMatchObject({
          company_id: ctx.companyId,
          is_active: true,
        });
      }
    }));
});
