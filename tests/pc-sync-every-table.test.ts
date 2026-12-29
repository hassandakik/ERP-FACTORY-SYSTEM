/**
 * Full offline mode: the change feed on every synced table at once.
 *
 * The other tests install the feed on a few tables. A first copy reads all of
 * them and one that cannot be read stops the whole copy, so this installs the
 * full feed, as a DBA would, and reads a page of each. It all happens in one
 * transaction that is rolled back.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { pool } from "../server/db";
import { loadPcSyncPolicy, readPublicSchema, resolvePcSyncPolicy } from "../server/offline/pcSync/tablePolicy.mjs";
import { readPrimaryKeys, renderChangeFeedInstallSql } from "../scripts/pc-sync/changeFeedSql.mjs";

let client: PoolClient;
let companyId: number;

const snapshot = async (table: string, company = companyId) =>
  (await client.query("SELECT row_data FROM pc_sync.snapshot_page($1, $2, NULL, 1000)", [table, [company]])).rows;

beforeAll(async () => {
  client = await pool.connect();
  const { rules, problems } = resolvePcSyncPolicy(loadPcSyncPolicy(), await readPublicSchema(client));
  expect(problems).toEqual([]);
  const install = renderChangeFeedInstallSql(rules, await readPrimaryKeys(client));
  await client.query("BEGIN");
  // The script commits for itself; here the surrounding transaction decides.
  await client.query(install.replace(/^(BEGIN|COMMIT);$/gm, ""));
  const code = `PCALL${Date.now()}`;
  const company = await client.query("INSERT INTO companies (code, name) VALUES ($1, $2) RETURNING id", [code, code]);
  companyId = Number(company.rows[0].id);
  await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(companyId)]);
});

afterAll(async () => {
  await client.query("ROLLBACK");
  client.release();
});

describe("the change feed on every synced table", () => {
  it("reads a first-copy page of each table", async () => {
    const { rows } = await client.query("SELECT t FROM pc_sync.snapshot_tables() AS t");
    expect(rows.length).toBeGreaterThan(400);
    const failed: string[] = [];
    for (const { t } of rows) {
      await client.query("SAVEPOINT page");
      try {
        await snapshot(t);
      } catch (error) {
        failed.push(`${t}: ${(error as Error).message}`);
        await client.query("ROLLBACK TO SAVEPOINT page");
      }
    }
    expect(failed).toEqual([]);
  });

  it("copies and follows a table that stores the company number as text", async () => {
    await client.query(
      "INSERT INTO factory_ground_scan_items (company_id, reference_number) VALUES ($1, 'PC-TEXT-1')",
      [String(companyId)]
    );
    expect(await snapshot("factory_ground_scan_items")).toHaveLength(1);
    expect(await snapshot("factory_ground_scan_items", companyId + 1)).toHaveLength(0);
    const { rows } = await client.query(
      "SELECT company_ids FROM pc_sync.changes WHERE table_name = 'factory_ground_scan_items'"
    );
    expect(rows).toEqual([{ company_ids: [companyId] }]);
  });
});
