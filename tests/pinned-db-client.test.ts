/**
 * Full offline mode (Phase E): server/lib/pinnedDbClient.ts. Inside a pinned
 * scope every pool query and every db.transaction runs on the caller's held
 * transaction: an inner transaction that fails rolls back to its own
 * savepoint, the caller's ROLLBACK undoes everything, and two transactions of
 * the same scope never interleave.
 */
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db, pool } from "../server/db";
import { pinnedDbClient, runWithPinnedDbClient } from "../server/lib/pinnedDbClient";

const rows = async (client: { query: (text: string) => Promise<{ rows: Array<{ v: string }> }> }) =>
  (await client.query("SELECT v FROM pin_test ORDER BY id")).rows.map((row) => row.v);

afterAll(async () => {
  await pool.end().catch(() => undefined);
});

describe("pinned database client", () => {
  it("runs pool queries and transactions on the held transaction, with savepoints for inner ones", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("CREATE TEMP TABLE pin_test (id serial PRIMARY KEY, v text) ON COMMIT DROP");
      await runWithPinnedDbClient(client, async () => {
        expect(pinnedDbClient()).toBe(client);
        await pool.query("INSERT INTO pin_test (v) VALUES ('a')");
        await db.execute(sql`INSERT INTO pin_test (v) VALUES ('b')`);
        await db.transaction(async (tx) => {
          await tx.execute(sql`INSERT INTO pin_test (v) VALUES ('c')`);
        });
        await expect(
          db.transaction(async (tx) => {
            await tx.execute(sql`INSERT INTO pin_test (v) VALUES ('lost')`);
            throw new Error("inner failure");
          })
        ).rejects.toThrow("inner failure");
        await db.transaction(async (tx) => {
          await tx.execute(sql`INSERT INTO pin_test (v) VALUES ('d')`);
          await tx.transaction(async (inner) => {
            await inner.execute(sql`INSERT INTO pin_test (v) VALUES ('e')`);
          });
        });
      });
      expect(pinnedDbClient()).toBeNull();
      expect(await rows(client)).toEqual(["a", "b", "c", "d", "e"]);
      await client.query("ROLLBACK");
      const outside = await pool.query("SELECT to_regclass('pg_temp.pin_test') AS t");
      expect(outside.rows[0].t).toBeNull();
    } finally {
      client.release();
    }
  });

  it("hands out one lease at a time, so concurrent transactions of a scope do not interleave", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("CREATE TEMP TABLE pin_test (id serial PRIMARY KEY, v text) ON COMMIT DROP");
      const order: string[] = [];
      await runWithPinnedDbClient(client, async () => {
        await Promise.all(
          ["x", "y"].map((v) =>
            db.transaction(async (tx) => {
              order.push(`start ${v}`);
              await tx.execute(sql`INSERT INTO pin_test (v) VALUES (${v})`);
              await new Promise((resolve) => setTimeout(resolve, 20));
              order.push(`end ${v}`);
            })
          )
        );
      });
      expect(order).toEqual(["start x", "end x", "start y", "end y"]);
      expect(await rows(client)).toEqual(["x", "y"]);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });

  it("lets a guard keep its lease and lock while the request saves in transactions of its own", async () => {
    const client = await pool.connect();
    const other = await pool.connect();
    try {
      await client.query("BEGIN");
      let unlock: () => Promise<unknown> = async () => undefined;
      await runWithPinnedDbClient(
        client,
        async () => {
          const guard = await pool.connect();
          const held = await guard.query("SELECT pg_try_advisory_lock($1, $2) AS locked", [77001, 1]);
          expect(held.rows[0].locked).toBe(true);
          const saving = await pool.connect();
          await saving.query("BEGIN");
          expect((await guard.query("SELECT 1 AS n")).rows[0].n).toBe(1);
          await saving.query("COMMIT");
          saving.release();
          unlock = async () => {
            await guard.query("SELECT pg_advisory_unlock($1, $2)", [77001, 1]);
            guard.release();
          };
        },
        { isolateFailures: true }
      );
      const free = async () =>
        (await other.query("SELECT pg_try_advisory_xact_lock($1, $2) AS free", [77001, 1])).rows[0].free;
      expect(await free()).toBe(false);
      await client.query("COMMIT");
      expect(await free()).toBe(true);
      await unlock();
    } finally {
      client.release();
      other.release();
    }
  });

  it("commits what a route writes after its answer, and lets nothing reach the connection later", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("CREATE TEMP TABLE pin_test (id serial PRIMARY KEY, v text) ON COMMIT DROP");
      const leases: PoolClient[] = [];
      await runWithPinnedDbClient(
        client,
        async () => {
          leases.push(await pool.connect());
          void pool.query("SELECT pg_sleep(0.05)");
          void pool.query("INSERT INTO pin_test (v) VALUES ('after the answer')");
          void db.transaction(async (tx) => {
            await tx.execute(sql`SELECT pg_sleep(0.05)`);
            await tx.execute(sql`INSERT INTO pin_test (v) VALUES ('its own transaction')`);
          });
          await new Promise((resolve) => setImmediate(resolve));
        },
        { isolateFailures: true }
      );
      expect((await rows(client)).sort()).toEqual(["after the answer", "its own transaction"]);
      await expect(leases[0].query("SELECT 1")).rejects.toThrow("PINNED_SCOPE_CLOSED");
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });

  it("leaves the pool untouched outside a scope", async () => {
    const a = await pool.query("SELECT pg_backend_pid() AS pid");
    expect(Number(a.rows[0].pid)).toBeGreaterThan(0);
    await db.transaction(async (tx) => {
      const r = await tx.execute(sql`SELECT txid_current() AS t`);
      expect(r.rows.length).toBe(1);
    });
  });
});
