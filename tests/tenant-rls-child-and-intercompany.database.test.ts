/**
 * Company separation of the tables migration 0119 covers, as the restricted
 * runtime role erp_app: child rows that follow their parent, and intercompany
 * rows that belong to two companies.
 *
 * Two worlds are seeded, one row per table each: company A and company B, both
 * trading with a third company. Row security is the subject here, so foreign
 * keys and triggers are switched off (session_replication_role) for this one
 * rolled-back transaction; policies apply regardless.
 */
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveDatabaseSsl } from "../server/lib/databaseSsl.mjs";

const databaseUrl = process.env.DATABASE_URL;
const describeDatabase = databaseUrl ? describe : describe.skip;

/** table: [column naming the owning row, owning table]. */
const CHILD_TABLES: Record<string, [string, string]> = {
  bale_recode_items: ["session_id", "bale_recode_sessions"],
  container_charges: ["container_id", "containers"],
  container_offloads: ["container_id", "containers"],
  container_offload_items: ["offload_id", "container_offloads"],
  credit_note_items: ["voucher_id", "vouchers"],
  customer_order_bale_removals: ["order_id", "customer_orders"],
  customer_order_bales: ["order_id", "customer_orders"],
  customer_order_charges: ["order_id", "customer_orders"],
  customer_order_lines: ["order_id", "customer_orders"],
  customer_proforma_lines: ["proforma_id", "customer_proformas"],
  draft_pos_sales: ["location_id", "locations"],
  draft_pos_sale_items: ["draft_id", "draft_pos_sales"],
  employee_group_members: ["employee_group_id", "employee_groups"],
  erp_payroll_run_items: ["run_id", "erp_payroll_runs"],
  factory_mix_batch_sources: ["mix_batch_id", "factory_mix_batches"],
  factory_target_bonus_category_allocations: ["allocation_set_id", "factory_target_bonus_category_allocation_sets"],
  factory_v3_load_bales: ["load_id", "factory_v3_loads"],
  mix_batch_sources: ["mix_batch_id", "mix_batches"],
  po_line_items: ["po_id", "purchase_orders"],
  salary_advance_deductions: ["salary_advance_id", "salary_advances"],
  sales_items: ["voucher_id", "vouchers"],
  stock_adjustment_vouchers: ["voucher_id", "vouchers"],
  stock_adjustment_items: ["adjustment_id", "stock_adjustment_vouchers"],
  stock_group_location_archive_items: ["archive_id", "stock_group_location_archives"],
  stock_item_location_prices: ["stock_item_id", "stock_items"],
  stock_transfer_vouchers: ["voucher_id", "vouchers"],
  stock_transfer_items: ["transfer_id", "stock_transfer_vouchers"],
  stock_transfer_revisions: ["transfer_id", "stock_transfer_vouchers"],
  stock_transfer_revision_items: ["revision_id", "stock_transfer_revisions"],
  supplier_container_loaded_items: ["container_id", "containers"],
  supplier_containers: ["supplier_id", "suppliers"],
  supplier_proforma_lines: ["proforma_id", "supplier_proformas"],
  waste_dispatch_items: ["dispatch_id", "waste_dispatches"],
  whatsapp_message_schedule_deliveries: ["schedule_id", "whatsapp_message_schedules"],
  whatsapp_message_schedule_recipients: ["schedule_id", "whatsapp_message_schedules"],
  intercompany_trade_revisions: ["trade_id", "intercompany_trades"],
  intercompany_trade_source_pos: ["trade_id", "intercompany_trades"],
  intercompany_shared_charge_po_allocations: ["trade_id", "intercompany_trades"],
  intercompany_destination_receipts: ["trade_id", "intercompany_trades"],
  intercompany_destination_receipt_items: ["receipt_id", "intercompany_destination_receipts"],
  intercompany_repair_requests: ["relationship_id", "intercompany_relationship_policies"],
};

/** Intercompany tables: the columns naming the world's own company and the third company. */
const COMPANY_TABLES: Record<string, { own: string; partner?: string }> = {
  inter_company_transfers: { own: "from_company_id", partner: "to_company_id" },
  intercompany_relationship_policies: { own: "source_company_id", partner: "destination_company_id" },
  intercompany_trades: { own: "source_company_id", partner: "destination_company_id" },
  intercompany_trade_cancellations: { own: "source_company_id", partner: "destination_company_id" },
  intercompany_container_payments: { own: "source_company_id", partner: "destination_company_id" },
  properties_supplier_aliases: { own: "source_company_id", partner: "properties_company_id" },
  intercompany_import_batches: { own: "source_company_id" },
  intercompany_shared_charge_invoices: { own: "source_company_id" },
  intercompany_permission_grants: { own: "granting_company_id" },
  // Named by its buying company only; the seller reaches it through the trade.
  intercompany_import_batch_containers: { own: "destination_company_id" },
};

const COVERED = [...Object.keys(CHILD_TABLES), ...Object.keys(COMPANY_TABLES)];
/** Named by the selling company only; the buying company shares it through its trade. */
const SHARED_BY_SELLER = ["intercompany_import_batches", "intercompany_shared_charge_invoices"];
/** Rows the third company shares with both worlds. */
const SHARED_WITH_PARTNER = [
  ...COVERED.filter((table) => COMPANY_TABLES[table]?.partner),
  ...Object.keys(CHILD_TABLES).filter((table) => table.startsWith("intercompany_")),
  ...SHARED_BY_SELLER,
];

/** Values a check constraint asks for where a plain one per type would be refused. */
const HASH = "a".repeat(64);
const checkedValues = (id: number): Record<string, Record<string, unknown>> => ({
  intercompany_trade_revisions: { kind: "line_edit" },
  intercompany_permission_grants: { scope: "relationship" },
  intercompany_relationship_policies: { relationship_type: "container_trade" },
  intercompany_import_batches: { file_sha256: HASH, request_fingerprint: HASH },
  intercompany_shared_charge_invoices: { charge_type: "freight" },
  intercompany_destination_receipts: {
    request_fingerprint: HASH,
    receipt_voucher_id: id,
    arrival_evidence: "evidence",
  },
  intercompany_trade_cancellations: { request_fingerprint: HASH, cancellation_evidence: "evidence" },
  intercompany_container_payments: {
    request_fingerprint: HASH,
    confirmation_evidence: "evidence",
    destination_payment_voucher_id: id + 10,
    source_cash_type: "bank",
    destination_cash_type: "bank",
  },
  properties_supplier_aliases: { history_digest: HASH, target_supplier_id: id + 10 },
});

/** The column holding a row's own number: `id`, except in two tables keyed by what they link. */
const KEYS: Record<string, string> = {
  whatsapp_message_schedule_recipients: "recipient_id",
  properties_supplier_aliases: "source_supplier_id",
};
const key = (table: string) => KEYS[table] ?? "id";

interface World {
  id: number;
  companyId: number;
  tag: string;
}

describeDatabase("company separation of child and intercompany tables for erp_app", () => {
  let client: Client;
  let a: World;
  let b: World;
  let partner = 0;
  let savepoint = 0;

  const scope = (companyId: number | null, authorized: number[] = []) =>
    client.query(
      `SELECT set_config('app.company_scope_maintenance', 'off', true), set_config('app.current_company_id', $1, true),
              set_config('app.authorized_company_ids', $2, true)`,
      [companyId ? String(companyId) : "", authorized.join(",")]
    );

  /** Runs a statement and undoes it; returns its row count, or the error code. */
  async function attempt(sql: string, params: unknown[] = []): Promise<number | string> {
    const name = `child_rls_${++savepoint}`;
    await client.query(`SAVEPOINT ${name}`);
    try {
      return (await client.query(sql, params)).rowCount ?? 0;
    } catch (error) {
      return String((error as { code?: string }).code);
    } finally {
      await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    }
  }

  const visible = async (table: string): Promise<number[]> =>
    (
      await client.query<{ id: string }>(
        `SELECT ${key(table)} AS id FROM ${table} WHERE ${key(table)} = ANY($1::bigint[]) ORDER BY 1`,
        [[a.id, b.id]]
      )
    ).rows.map((row) => Number(row.id));

  const asOwner = async <T>(work: () => Promise<T>): Promise<T> => {
    await client.query("RESET ROLE");
    try {
      return await work();
    } finally {
      await client.query("SET LOCAL ROLE erp_app");
    }
  };

  const rowOf = (table: string, id: number) =>
    asOwner(
      async () =>
        (
          await client.query<{ row: object }>(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE ${key(table)} = $1`, [
            id,
          ])
        ).rows[0].row
    );
  const insertRow = (table: string, row: object) =>
    attempt(`INSERT INTO ${table} SELECT (jsonb_populate_record(NULL::${table}, $1::jsonb)).*`, [JSON.stringify(row)]);

  /** One row holding the world's ID, its company and a plain value in every other required column. */
  async function seed(table: string, world: World) {
    const child = CHILD_TABLES[table];
    const own = COMPANY_TABLES[table];
    const values: Record<string, unknown> = { [key(table)]: world.id, ...checkedValues(world.id)[table] };
    if (child) values[child[0]] = world.id;
    if (own) values[own.own] = world.companyId;
    if (own?.partner) values[own.partner] = partner;
    if (table === "intercompany_import_batch_containers") Object.assign(values, { batch_id: world.id });
    if (table.startsWith("intercompany_shared_charge_") && table.includes("allocations")) {
      Object.assign(values, { invoice_id: world.id, trade_id: world.id });
    }
    const { rows: columns } = await client.query<{ name: string; type: string }>(
      `SELECT column_name AS name, data_type AS type FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1 AND is_nullable = 'NO' AND column_default IS NULL`,
      [table]
    );
    for (const { name, type } of columns) {
      if (name in values) continue;
      if (name === "company_id") values[name] = world.companyId;
      else if (/int/.test(type)) values[name] = world.id;
      else if (/numeric|double|real/.test(type)) values[name] = 1;
      else if (/date|timestamp/.test(type)) values[name] = "2026-01-01";
      else if (/json/.test(type)) values[name] = "{}";
      else if (type === "boolean") values[name] = false;
      else values[name] = world.tag;
    }
    const names = Object.keys(values);
    await client.query(
      `INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")})`,
      Object.values(values)
    );
  }

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl, ssl: resolveDatabaseSsl(databaseUrl) });
    await client.connect();
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = replica");
    const suffix = `${process.pid % 10000}${Date.now() % 100000}`;
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO companies (name, code) VALUES ($1::text, $1::varchar), ($2::text, $2::varchar), ($3::text, $3::varchar) RETURNING id`,
      [`CA${suffix}`, `CB${suffix}`, `CP${suffix}`]
    );
    partner = rows[2].id;
    const base = 1_900_000_000 + (Number(suffix) % 100_000_000);
    a = { id: base, companyId: rows[0].id, tag: `A${suffix}`.slice(0, 10) };
    b = { id: base + 1, companyId: rows[1].id, tag: `B${suffix}`.slice(0, 10) };
    const parents = new Set(Object.values(CHILD_TABLES).map(([, parent]) => parent));
    const tables = [...new Set([...parents, ...COVERED, "intercompany_shared_charge_allocations"])];
    for (const world of [a, b]) for (const table of tables) await seed(table, world);
    // The buying company of each world's trade is the third company, whose
    // container row then hangs on the batch and the trade.
    await client.query(
      `INSERT INTO intercompany_import_batch_containers (batch_id, container_number, destination_company_id, trade_id)
       VALUES ($1, 'P1', $3, $1), ($2, 'P2', $3, $2)`,
      [a.id, b.id, partner]
    );
    await client.query("SET LOCAL ROLE erp_app");
  });

  afterAll(async () => {
    if (!client) return;
    await client.query("ROLLBACK").catch(() => undefined);
    await client.end();
  });

  it("covers every protected table without a company_id, each below a protected parent, without forcing the owner", () =>
    asOwner(async () => {
      const { rows } = await client.query<{ name: string; forced: boolean }>(
        `SELECT c.relname AS name, c.relforcerowsecurity AS forced FROM pg_class c
          WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relrowsecurity
            AND EXISTS (SELECT 1 FROM pg_policies p
                         WHERE p.tablename = c.relname AND p.policyname = c.relname || '_company_scope_policy')
            AND c.relname = ANY($1::text[])`,
        [COVERED]
      );
      expect(rows.map((row) => row.name).sort()).toEqual([...COVERED].sort());
      expect(rows.filter((row) => row.forced)).toEqual([]);
      const parents = [...new Set(Object.values(CHILD_TABLES).map(([, parent]) => parent))];
      const open = await client.query(
        `SELECT relname FROM pg_class WHERE relname = ANY($1::text[]) AND relkind = 'r' AND NOT relrowsecurity`,
        [parents]
      );
      expect(open.rows).toEqual([]);
    }));

  it.each(COVERED)("%s: a company reads, inserts, changes and moves only its own rows", async (table) => {
    const id = key(table);
    const ownerColumn = CHILD_TABLES[table]?.[0] ?? COMPANY_TABLES[table].own;
    const foreignOwner = CHILD_TABLES[table] ? b.id : b.companyId;
    const [ownRow, foreignRow] = [await rowOf(table, a.id), await rowOf(table, b.id)];

    await scope(null);
    expect(await attempt(`SELECT 1 FROM ${table} WHERE ${id} = $1`, [a.id])).toBe("22023");
    await scope(b.companyId);
    expect(await visible(table)).toEqual([b.id]);
    await scope(b.companyId, [a.companyId]);
    expect(await visible(table)).toEqual([a.id, b.id]);

    await scope(a.companyId);
    expect(await visible(table)).toEqual([a.id]);
    expect(await insertRow(table, { ...foreignRow, [id]: b.id + 1 })).toBe("42501");
    expect(await attempt(`UPDATE ${table} SET ${id} = ${id} WHERE ${id} = $1`, [b.id])).toBe(0);
    expect(await attempt(`DELETE FROM ${table} WHERE ${id} = $1`, [b.id])).toBe(0);
    // A batch or invoice stays its company's through the trade below it, whichever seller it names.
    if (!SHARED_BY_SELLER.includes(table)) {
      expect(await attempt(`UPDATE ${table} SET ${ownerColumn} = $2 WHERE ${id} = $1`, [a.id, foreignOwner])).toBe(
        "42501"
      );
    }

    // Its own row, with every company of the row in scope, is writable.
    await scope(a.companyId, [partner]);
    expect(await attempt(`UPDATE ${table} SET ${id} = ${id} WHERE ${id} = $1`, [a.id])).toBe(1);
    await client.query("SAVEPOINT own_row");
    expect((await client.query(`DELETE FROM ${table} WHERE ${id} = $1`, [a.id])).rowCount).toBe(1);
    expect(await insertRow(table, ownRow)).toBe(1);
    await client.query("ROLLBACK TO SAVEPOINT own_row");
  });

  it.each(SHARED_WITH_PARTNER)("%s: the other company of the pair reads the row", async (table) => {
    await scope(partner);
    expect(await visible(table)).toEqual([a.id, b.id]);
  });

  it("lets either company of a pair write its row, as a posting pinned to one side does, and no third company", async () => {
    for (const table of COVERED.filter((name) => COMPANY_TABLES[name]?.partner)) {
      const id = key(table);
      const row = await rowOf(table, a.id);
      const touch = () => attempt(`UPDATE ${table} SET ${id} = ${id} WHERE ${id} = $1`, [a.id]);
      await scope(a.companyId);
      expect(await touch(), table).toBe(1);
      await scope(partner);
      expect(await touch(), table).toBe(1);
      await scope(b.companyId);
      expect(await touch(), table).toBe(0);
      expect(await insertRow(table, { ...row, [id]: b.id + 1 }), table).toBe("42501");
    }
  });

  it("keeps a new batch and shared invoice with the selling company", async () => {
    for (const table of SHARED_BY_SELLER) {
      const row = await rowOf(table, a.id);
      await scope(partner);
      expect(await insertRow(table, { ...row, id: b.id + 1 }), table).toBe("42501");
      expect(await attempt(`UPDATE ${table} SET id = id WHERE id = $1`, [a.id]), table).toBe(1);
    }
  });

  it("shows the lines of a proforma to the company it is addressed to", async () => {
    await asOwner(() =>
      client.query("UPDATE supplier_proformas SET destination_company_id = $1 WHERE id = $2", [partner, a.id])
    );
    await scope(partner);
    expect(await visible("supplier_proforma_lines")).toEqual([a.id]);
  });
});
