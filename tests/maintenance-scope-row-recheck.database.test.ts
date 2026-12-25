/**
 * Company-scope row security when a statement waits for another session's
 * uncommitted update of the same row (migration 0115), with two real sessions.
 *
 * After the other session commits, PostgreSQL checks the new version of the row
 * again and first runs every scope lookup of the policy. Maintenance work, which
 * has no company, must finish; a session without the maintenance scope must
 * still be refused without a company and still see only its own company.
 *
 * Both sessions run as erp_app, which every policy binds. The application's
 * owner connection meets the same policy on tables that force row security,
 * such as stock_items.
 */
import type { PoolClient } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "maintrecheck";
let ctx: TestContext;
let otherCompanyId: number;
let itemId: number;

/** What the first session does to the item; $2 is the other company. */
const CHANGES = {
  rename: `UPDATE stock_items SET name = name || '+' WHERE id = $1 AND $2::int IS NOT NULL`,
  moveAway: `UPDATE stock_items SET company_id = $2 WHERE id = $1`,
};

const STATEMENTS = {
  read: `SELECT id FROM stock_items WHERE id = $1`,
  lock: `SELECT name FROM stock_items WHERE id = $1 FOR UPDATE`,
  update: `UPDATE stock_items SET reorder_level = 7 WHERE id = $1 RETURNING name, reorder_level`,
  remove: `DELETE FROM stock_items WHERE id = $1`,
  insert: `INSERT INTO stock_items (company_id, code, name, uom)
           SELECT company_id, 'MRCHK-2', 'x', 'PCS' FROM (SELECT $1::int AS company_id) row`,
  lookup: `SELECT erp_current_company_id() WHERE $1::int IS NOT NULL`,
};

type Scope = { maintenance?: boolean; companyId?: number | string };

async function beginAs(client: PoolClient, { maintenance = false, companyId = "" }: Scope) {
  await client.query("BEGIN");
  await client.query(
    `SELECT set_config('role', 'erp_app', true),
            set_config('app.company_scope_maintenance', $1, true),
            set_config('app.current_company_id', $2, true),
            set_config('app.authorized_company_ids', '', true)`,
    [maintenance ? "on" : "off", String(companyId)]
  );
}

/** Runs `work` in a transaction of its own that is rolled back. */
async function inScope<T>(scope: Scope, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await beginAs(client, scope);
    return await work(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function waitUntilBlocked(pid: number) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const { rows } = await pool.query(`SELECT cardinality(pg_blocking_pids($1)) > 0 AS blocked`, [pid]);
    if (rows[0].blocked) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("The second session never waited for the first");
}

/**
 * The first session changes the item and keeps it uncommitted; the second runs
 * `statement` in `scope` and waits; then the first commits.
 */
async function runWhileRowIsBusy(scope: Scope, change: keyof typeof CHANGES, statement: keyof typeof STATEMENTS) {
  const first = await pool.connect();
  try {
    await beginAs(first, { maintenance: true, companyId: ctx.companyId });
    await first.query(CHANGES[change], [itemId, otherCompanyId]);
    return await inScope(scope, async (second) => {
      const { rows } = await second.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      const outcome = second.query(STATEMENTS[statement], [itemId]).then(
        (result) => ({ rowCount: result.rowCount, rows: result.rows }),
        (error: { code?: string; message?: string }) => ({ code: error.code, message: error.message })
      );
      await waitUntilBlocked(rows[0].pid);
      await first.query("COMMIT");
      return outcome;
    });
  } finally {
    await first.query("ROLLBACK");
    first.release();
  }
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  const other = await pool.query<{ id: number }>(
    `INSERT INTO companies (code, name) VALUES ('MRCHKB', $1) RETURNING id`,
    [`${TEST_PREFIX}_OtherCompany`]
  );
  otherCompanyId = other.rows[0].id;
}, 120000);

beforeEach(async () => {
  await pool.query(`DELETE FROM stock_items WHERE code = 'MRCHK-1'`);
  const item = await pool.query<{ id: number }>(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, 'MRCHK-1', 'Busy', 'PCS') RETURNING id`,
    [ctx.companyId]
  );
  itemId = item.rows[0].id;
});

afterAll(async () => {
  await pool.query(`DELETE FROM stock_items WHERE code = 'MRCHK-1'`);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("maintenance scope without a company, waiting for a busy row", () => {
  it("finishes an update", async () => {
    expect(await runWhileRowIsBusy({ maintenance: true }, "rename", "update")).toEqual({
      rowCount: 1,
      rows: [{ name: "Busy+", reorder_level: "7.000" }],
    });
  });

  it("finishes a row lock and a delete", async () => {
    expect(await runWhileRowIsBusy({ maintenance: true }, "rename", "lock")).toEqual({
      rowCount: 1,
      rows: [{ name: "Busy+" }],
    });
    expect(await runWhileRowIsBusy({ maintenance: true }, "rename", "remove")).toMatchObject({ rowCount: 1 });
  });
});

describe("outside the maintenance scope nothing widens", () => {
  it("refuses to read or write without a company", async () => {
    for (const name of Object.keys(STATEMENTS) as Array<keyof typeof STATEMENTS>)
      await expect(
        inScope({}, (client) => client.query(STATEMENTS[name], [itemId])),
        name
      ).rejects.toMatchObject({
        code: "22023",
        message: expect.stringContaining("app.current_company_id is required"),
      });
  });

  it("still shows a waiting company only its own rows", async () => {
    expect(await runWhileRowIsBusy({ companyId: ctx.companyId }, "rename", "update")).toMatchObject({
      rowCount: 1,
    });
    // The other session moved the row to another company while this one waited.
    expect(await runWhileRowIsBusy({ companyId: ctx.companyId }, "moveAway", "update")).toMatchObject({
      rowCount: 0,
    });
  });
});

describe("erp_current_company_id()", () => {
  const lookup = (scope: Scope) =>
    inScope(scope, async (client) => (await client.query("SELECT erp_current_company_id() AS id")).rows[0].id);

  it("is empty only in the maintenance scope with no company set", async () => {
    expect(await lookup({ maintenance: true })).toBeNull();
    expect(await lookup({ maintenance: true, companyId: 42 })).toBe(42);
    expect(await lookup({ companyId: 42 })).toBe(42);
    await expect(lookup({})).rejects.toMatchObject({ code: "22023" });
  });

  it("refuses a malformed company in either scope", async () => {
    for (const maintenance of [true, false]) {
      await expect(lookup({ maintenance, companyId: "x" })).rejects.toMatchObject({ code: "22P02" });
      await expect(lookup({ maintenance, companyId: 0 })).rejects.toMatchObject({ code: "22023" });
    }
  });

  it("is read once per query by the policies, not once per row", async () => {
    const plan = await inScope({ companyId: ctx.companyId }, async (client) => {
      const { rows } = await client.query<{ "QUERY PLAN": string }>(
        `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) SELECT id FROM stock_items`
      );
      return rows.map((row) => row["QUERY PLAN"]);
    });
    const initPlans = plan.flatMap((line, index) => (/^\s*InitPlan/.test(line) ? [plan[index + 1]] : []));
    expect(initPlans).toHaveLength(3);
    for (const line of initPlans) expect(line).toMatch(/loops=1\)|never executed/);
    expect(plan.join("\n")).not.toContain("erp_current_company_id()");
  });
});
