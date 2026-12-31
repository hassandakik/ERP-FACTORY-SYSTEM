/**
 * The change feed on a database like live: its owner is an ordinary login, so
 * the row security of the tables binds the feed's own functions too.
 */
import { expect, it } from "vitest";
import { refreshChangeFeed } from "../scripts/pc-sync/refreshChangeFeed.mjs";
import { withRollback } from "./helpers/dbGuardHarness";

type Client = Parameters<Parameters<typeof withRollback>[0]>[0];

/** Installs the feed as a deploy does (its own BEGIN and COMMIT left out), then hands it to an ordinary login. */
async function installForLimitedOwner(client: Client): Promise<void> {
  await client.query(`DROP SCHEMA IF EXISTS pc_sync CASCADE;
    CREATE ROLE pc_sync_probe_owner NOSUPERUSER NOBYPASSRLS; CREATE ROLE pc_sync_probe_app NOSUPERUSER NOBYPASSRLS`);
  const insideThisTransaction = {
    query: (sql: string) => client.query(sql.replace(/^BEGIN;$/m, "").replace(/^COMMIT;$/m, "")),
  };
  expect(await refreshChangeFeed(insideThisTransaction, { installFor: "pc_sync_probe_app" })).toBe("installed");
  // After the install, which locks each table: granted first, a table being vacuumed deadlocks with the install.
  await client.query(`GRANT USAGE ON SCHEMA public TO pc_sync_probe_owner, pc_sync_probe_app;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO pc_sync_probe_owner;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO pc_sync_probe_owner;
    GRANT ALL ON SCHEMA pc_sync TO pc_sync_probe_owner;
    ALTER TABLE pc_sync.changes OWNER TO pc_sync_probe_owner;
    ALTER TABLE pc_sync.table_policy OWNER TO pc_sync_probe_owner;
    ALTER FUNCTION pc_sync.row_companies(text, jsonb, integer) OWNER TO pc_sync_probe_owner;
    ALTER FUNCTION pc_sync.capture() OWNER TO pc_sync_probe_owner;
    ALTER FUNCTION pc_sync.snapshot_page(text, integer[], jsonb, integer) OWNER TO pc_sync_probe_owner`);
}

async function addCompany(client: Client, code: string): Promise<number> {
  const { rows } = await client.query("INSERT INTO companies (code, name) VALUES ($1, $2) RETURNING id", [code, code]);
  return Number(rows[0].id);
}

async function addVoucher(client: Client, companyId: number, number: string): Promise<number> {
  const { rows } = await client.query(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
     VALUES ($1, $2, 'Journal', '2026-12-01', 0) RETURNING id`,
    [companyId, number]
  );
  return Number(rows[0].id);
}

it("copies and records every company's rows, whichever company the session is in", async () => {
  await withRollback(async (client) => {
    await installForLimitedOwner(client);
    const [first, second, other] = [
      await addCompany(client, "PCLO_A"),
      await addCompany(client, "PCLO_B"),
      await addCompany(client, "PCLO_C"),
    ];
    const vouchers = [await addVoucher(client, first, "PCLO-1"), await addVoucher(client, second, "PCLO-2")];
    await addVoucher(client, other, "PCLO-3");

    for (const scope of ["", String(first)]) {
      await client.query("SELECT set_config('app.current_company_id', $1, true)", [scope]);
      await client.query("SET LOCAL ROLE pc_sync_probe_app");
      const { rows } = await client.query(
        "SELECT row_key->>'id' AS id FROM pc_sync.snapshot_page('vouchers', $1, NULL, 1000)",
        [[first, second]]
      );
      expect(rows.map((row) => Number(row.id))).toEqual(vouchers);
      // The caller's own view is as narrow as before.
      const scoped = await client.query(
        "SELECT coalesce(current_setting('app.company_scope_maintenance', true), '') AS v"
      );
      expect(scoped.rows[0].v).not.toBe("on");
      await client.query("RESET ROLE");
    }

    // A line finds its company through a voucher the saving session may not see.
    await client.query("SELECT set_config('app.current_company_id', '', true)");
    const location = await client.query(
      "INSERT INTO locations (company_id, code, name) VALUES ($1, 'PCLO', 'PCLO') RETURNING id",
      [second]
    );
    await client.query("INSERT INTO stock_transfer_vouchers (voucher_id, destination_location_id) VALUES ($1, $2)", [
      vouchers[1],
      location.rows[0].id,
    ]);
    const line = await client.query(
      "SELECT company_ids FROM pc_sync.changes WHERE table_name = 'stock_transfer_vouchers' ORDER BY seq DESC LIMIT 1"
    );
    expect(line.rows[0].company_ids).toEqual([second]);
    const left = await client.query("SELECT current_setting('app.company_scope_maintenance', true) AS v");
    expect(left.rows[0].v).not.toBe("on");
  });
});

it("is not installed until offline PCs are switched on", async () => {
  await withRollback(async (client) => {
    await client.query("DROP SCHEMA IF EXISTS pc_sync CASCADE");
    expect(await refreshChangeFeed(client)).toBe("not-installed");
    expect((await client.query("SELECT to_regnamespace('pc_sync') AS feed")).rows[0].feed).toBeNull();
  });
});
