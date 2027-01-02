/**
 * Company-scope row security as the restricted runtime role erp_app
 * (migrations 0068 and 0069, audit item 3.12).
 *
 * Everything runs in one transaction on the migrated database that is rolled
 * back at the end; failing statements are wrapped in savepoints. The
 * connection is the owner/superuser used by the test suite, which switches to
 * erp_app with SET LOCAL ROLE exactly as a login member of erp_app would be.
 */
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveDatabaseSsl } from "../server/lib/databaseSsl.mjs";

const databaseUrl = process.env.DATABASE_URL;
const describeDatabase = databaseUrl ? describe : describe.skip;

type Scope = { companyId?: number; authorized?: number[]; maintenance?: boolean };

describeDatabase("tenant row security for the erp_app runtime role", () => {
  let client: Client;
  let companyA = 0;
  let companyB = 0;
  let savepoint = 0;

  const scope = ({ companyId, authorized = [], maintenance = false }: Scope) =>
    client.query(
      `SELECT set_config('app.company_scope_maintenance', $1, true),
              set_config('app.current_company_id', $2, true),
              set_config('app.authorized_company_ids', $3, true)`,
      [maintenance ? "on" : "off", companyId ? String(companyId) : "", authorized.join(",")]
    );

  /** Runs a statement that may fail, leaving the outer transaction usable. */
  async function attempt(sql: string, params: unknown[] = []): Promise<{ code?: string; message?: string }> {
    const name = `tenant_rls_${++savepoint}`;
    await client.query(`SAVEPOINT ${name}`);
    try {
      await client.query(sql, params);
      await client.query(`RELEASE SAVEPOINT ${name}`);
      return {};
    } catch (error) {
      await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
      const { code, message } = error as { code?: string; message?: string };
      return { code, message };
    }
  }

  const asRuntime = () => client.query("SET LOCAL ROLE erp_app");
  const asOwner = () => client.query("RESET ROLE");

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl, ssl: resolveDatabaseSsl(databaseUrl) });
    await client.connect();
    await client.query("BEGIN");
    const suffix = `${process.pid}${Date.now() % 100000}`;
    const companies = await client.query<{ id: number }>(
      `INSERT INTO companies (name, code) VALUES ($1, $2), ($3, $4) RETURNING id`,
      [`RLS A ${suffix}`, `RLA${suffix}`, `RLS B ${suffix}`, `RLB${suffix}`]
    );
    [companyA, companyB] = companies.rows.map((row) => row.id);
    for (const [companyId, tag] of [
      [companyA, "a"],
      [companyB, "b"],
    ] as const) {
      await client.query(`INSERT INTO locations (company_id, name, code) VALUES ($1, $2, $3)`, [
        companyId,
        `loc-${tag}`,
        `L${tag}${suffix}`,
      ]);
      await client.query(`INSERT INTO employee_groups (company_id, name) VALUES ($1, $2)`, [companyId, `grp-${tag}`]);
      await client.query(`INSERT INTO file_folders (company_id, name) VALUES ($1, $2)`, [companyId, `dir-${tag}`]);
      await client.query(
        `INSERT INTO suppliers (company_id, code, email, legal_name) VALUES ($1, $2, 'rls@example.test', $3)`,
        [companyId, `S${tag}${suffix}`, `supplier-${tag}`]
      );
      await client.query(`INSERT INTO company_settings (company_id) VALUES ($1)`, [companyId]);
    }
    // A parent company's proforma addressed to company B.
    const supplierA = await client.query<{ id: number }>(`SELECT id FROM suppliers WHERE company_id = $1`, [companyA]);
    await client.query(
      `INSERT INTO supplier_proformas (company_id, supplier_id, reference, destination_company_id)
       VALUES ($1, $2, 'to-b', $3), ($1, $2, 'a-only', NULL)`,
      [companyA, supplierA.rows[0].id, companyB]
    );
  });

  afterAll(async () => {
    if (!client) return;
    await client.query("ROLLBACK").catch(() => undefined);
    await client.end();
  });

  it("is a restricted role: no superuser, no BYPASSRLS, no DDL, migration history read-only", async () => {
    const role = await client.query(
      `SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolcanlogin FROM pg_roles WHERE rolname = 'erp_app'`
    );
    expect(role.rows).toEqual([
      { rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false, rolcanlogin: false },
    ]);
    await asRuntime();
    expect((await attempt("CREATE TABLE tenant_rls_probe_ddl (id int)")).code).toBe("42501");
    expect((await attempt("ALTER TABLE locations ADD COLUMN tenant_rls_probe int")).code).toBe("42501");
    expect((await attempt("DELETE FROM schema_migrations WHERE false")).code).toBe("42501");
    expect((await attempt("SELECT count(*) FROM schema_migrations")).code).toBeUndefined();
    await asOwner();
  });

  it("fails closed without a tenant scope", async () => {
    await asRuntime();
    await scope({});
    expect((await attempt("SELECT count(*) FROM locations")).code).toBe("22023");
    await asOwner();
  });

  it("shows company A only its own rows, and the owner still sees both companies", async () => {
    const tables = ["locations", "employee_groups", "file_folders", "suppliers", "company_settings"];
    await asRuntime();
    await scope({ companyId: companyA });
    for (const table of tables) {
      const { rows } = await client.query(
        `SELECT DISTINCT company_id FROM ${table} WHERE company_id = ANY($1::int[]) ORDER BY 1`,
        [[companyA, companyB]]
      );
      expect(
        rows.map((row) => row.company_id),
        table
      ).toEqual([companyA]);
    }
    await asOwner();
    // ENABLE, not FORCE: the owner the application connects as today is unaffected.
    const owner = await client.query(
      `SELECT count(DISTINCT company_id)::int AS n FROM locations WHERE company_id = ANY($1)`,
      [[companyA, companyB]]
    );
    expect(owner.rows[0].n).toBe(2);
  });

  it("rejects company A writing company B's rows", async () => {
    await asRuntime();
    await scope({ companyId: companyA });
    const insert = await attempt(`INSERT INTO locations (company_id, name, code) VALUES ($1, 'x', 'RLS-X')`, [
      companyB,
    ]);
    expect(insert.code).toBe("42501");
    const moved = await attempt(`UPDATE locations SET company_id = $2 WHERE company_id = $1`, [companyA, companyB]);
    expect(moved.code).toBe("42501");
    const hidden = await client.query(`UPDATE employee_groups SET name = 'hijacked' WHERE company_id = $1`, [companyB]);
    expect(hidden.rowCount).toBe(0);
    await asOwner();
  });

  it("keeps cross-company paths working: authorized companies, maintenance, and the counterpart company", async () => {
    await asRuntime();
    await scope({ companyId: companyA, authorized: [companyB] });
    const both = await client.query(
      `SELECT count(DISTINCT company_id)::int AS n FROM suppliers WHERE company_id = ANY($1)`,
      [[companyA, companyB]]
    );
    expect(both.rows[0].n).toBe(2);

    await scope({ maintenance: true });
    const all = await client.query(
      `SELECT count(DISTINCT company_id)::int AS n FROM file_folders WHERE company_id = ANY($1)`,
      [[companyA, companyB]]
    );
    expect(all.rows[0].n).toBe(2);

    await scope({ companyId: companyB });
    const proformas = await client.query(`SELECT reference FROM supplier_proformas WHERE company_id = $1`, [companyA]);
    expect(proformas.rows.map((row) => row.reference)).toEqual(["to-b"]);
    await asOwner();
  });

  it("refuses a foreign-company insert on every covered table", async () => {
    const covered = await client.query<{ table_name: string; company_type: string }>(
      `SELECT c.relname AS table_name, format_type(a.atttypid, a.atttypmod) AS company_type
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'company_id'
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity AND NOT c.relforcerowsecurity
        ORDER BY 1`
    );
    // 312 from 0068, plus supplier_masters (0072), the six Retail online-order tables
    // (0086-0090, bbdd21c4) and factory_label_design_colors (0093) created with the same policy,
    // the five tables of 0112, worker_masters (0113), product_masters (0114), uploaded_images (0120),
    // import_undo_snapshots (0121), split_voucher_plans (0134), container_offload_suspended_sales (0137)
    // and sp_offload_suspended_sales (0141).
    expect(covered.rows.length).toBe(332);
    await asRuntime();
    await scope({ companyId: companyA });
    const notRefused: string[] = [];
    for (const { table_name: table } of covered.rows) {
      const policy = await client.query(
        `SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = $1
            AND qual LIKE '%erp_current_company_id()%' AND with_check LIKE '%erp_current_company_id()%'`,
        [table]
      );
      // PostgreSQL checks the policy before NOT NULL / CHECK constraints, so a
      // row carrying only a foreign company_id is refused by the policy itself.
      const result = await attempt(`INSERT INTO ${table} (company_id) VALUES ($1)`, [companyB]);
      const refusedByPolicy = result.code === "42501" && /row-level security/.test(result.message ?? "");
      if (policy.rowCount !== 1 || !refusedByPolicy) notRefused.push(`${table}: ${result.code} ${result.message}`);
    }
    await asOwner();
    expect(notRefused).toEqual([]);
  });
});
