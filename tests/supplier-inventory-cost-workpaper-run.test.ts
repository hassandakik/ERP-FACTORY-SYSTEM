/**
 * The supplier inventory cost workpaper (scripts/audit-erp-supplier-inventory-cost.ts)
 * only reads: run as a process it refuses --apply before touching the
 * database, and its audit opens one REPEATABLE READ READ ONLY transaction,
 * issues no INSERT, UPDATE, DELETE or TRUNCATE, rolls back and reports itself
 * read-only. The flag rules are unit-tested in
 * tests/supplier-inventory-cost-workpaper.test.ts.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import { pool } from "../server/db";
import { auditSupplierCost } from "../scripts/audit-erp-supplier-inventory-cost";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const run = promisify(execFile);
const SCRIPT = "scripts/audit-erp-supplier-inventory-cost.ts";

describe("supplier inventory cost workpaper", () => {
  it("refuses --apply as a process", async () => {
    const result = await run(process.execPath, ["--import", "tsx", SCRIPT, "--apply"], { env: process.env }).then(
      () => ({ code: 0, out: "" }),
      (error: { code?: number; stdout?: string; stderr?: string }) => ({
        code: error.code ?? 1,
        out: `${error.stdout ?? ""}${error.stderr ?? ""}`,
      })
    );
    expect(result.code).not.toBe(0);
    expect(result.out).toContain("Writes are disabled. Historical source values must be proven first.");
  }, 60_000);

  it("audits inside one read-only transaction and writes nothing", () =>
    withRolledBackPool(async (client) => {
      const one = async (text: string, params: unknown[]) => (await client.query(text, params)).rows[0].id as number;
      const tag = `SICW${process.pid}${Date.now().toString(36)}`.toUpperCase().slice(0, 18);
      const company = await one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
        [tag]
      );
      const supplier = await one(
        `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Workpaper Supplier', '') RETURNING id`,
        [company, `${tag}S`]
      );
      const group = await one(`INSERT INTO stock_groups (company_id, code, name) VALUES ($1, $2, 'HMD') RETURNING id`, [
        company,
        `${tag}G`,
      ]);
      const repairRun = await one(
        `INSERT INTO historical_sales_cost_repair_runs (algorithm_version, created_by, source_cutoff_at, status)
         VALUES ('test', 'test', now(), 'ready') RETURNING id`,
        []
      );

      // Record the statements exactly as the workpaper sends them (the routed
      // test pool turns BEGIN into a savepoint underneath).
      const routed = (await pool.connect()) as PoolClient;
      const sent: string[] = [];
      vi.spyOn(pool, "connect").mockImplementation(
        (async () =>
          new Proxy(routed, {
            get(target, property) {
              if (property === "query") {
                return (text: unknown, ...rest: unknown[]) => {
                  sent.push((typeof text === "string" ? text : (text as { text: string }).text).replace(/\s+/g, " "));
                  return (target.query as (...args: unknown[]) => unknown)(text, ...rest);
                };
              }
              const value = Reflect.get(target, property);
              return typeof value === "function" ? value.bind(target) : value;
            },
          })) as never
      );

      const report = await auditSupplierCost(company, supplier, group, repairRun);
      expect(report).toMatchObject({ readOnly: true, company, supplier, stockGroup: group, items: [] });
      // The read-only transaction is opened before any audit read.
      const begin = sent.indexOf("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
      expect(begin).toBeGreaterThanOrEqual(0);
      expect(begin).toBeLessThan(sent.findIndex((statement) => /FROM suppliers/.test(statement)));
      expect(sent.at(-1)).toBe("ROLLBACK");
      expect(
        sent.filter((statement) => /\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|TRUNCATE)\b/i.test(statement))
      ).toEqual([]);
    }));
});
