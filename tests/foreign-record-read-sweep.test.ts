/**
 * Foreign-record read sweep: no read route returns another company's record
 * when it is asked for that record's ID.
 *
 * Inside one rolled-back transaction, a second ("foreign") company gets one
 * row in every company-owned table that can be filled generically, every row
 * with the same ID and with a marker text in its required and descriptive
 * text columns. The world's Admin, who holds every named permission but
 * belongs only to its own company, then calls every session-authenticated GET
 * route that takes an ID parameter with that ID in each ID position. No
 * response may contain the marker.
 *
 * The sweep needs no mapping from routes to tables: whichever table a route
 * reads, the foreign row with that ID is there. A route that looks records up
 * by ID without scoping the lookup to the active company returns the marker
 * and fails the sweep, naming the route. Hand-written cases for specific
 * routes stay in tests/direct-id-company-isolation.test.ts.
 */
import fs from "node:fs";
import path from "node:path";
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const FOREIGN_ID = 2_000_000_011;
const MARKER = "ZZFOREIGNLEAKZZ";
const REQUEST_TIMEOUT_MS = 15_000;

/** Same exclusions as the deep read sweep: side effects, files, external services and live feeds. */
const EXCLUDED_PATTERNS: RegExp[] = [
  /(^|\/)(debug)(\/|$)/i,
  /(repair|recalc|migration|migrate|cutover|backup|restore|reset|seed|rebuild|purge)/i,
  /(^|\/)(run|apply|execute|trigger|sync)(\/|$)/i,
  /(export|download|template|print|pdf|xlsx|csv|zip|image|photo|file|attachment|document)/i,
  /(whatsapp|email|openai|gemini|ai-validation|track|trace|webhook|stream|events|live)/i,
];

/** Columns that, when nullable, still get the marker so a leaked row is recognisable. */
const DESCRIPTIVE_COLUMN = /^(name|code|title|description|notes?|narration|label|reference|remarks)$/;

interface Column {
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: "YES" | "NO";
  column_default: string | null;
  character_maximum_length: number | null;
}

/** A request path for a route, or null when a parameter cannot be filled with the foreign ID or a fixed value. */
export function foreignRequestPath(routePath: string): string | null {
  let unfillable = false;
  const filled = routePath.replace(/:(\w+)\??/g, (_, name: string) => {
    const key = name.toLowerCase();
    if (key === "id" || (key.endsWith("id") && !["userid", "sessionid"].includes(key))) return String(FOREIGN_ID);
    if (key === "year") return "2026";
    if (key === "month") return "12";
    if (key === "date") return "2026-12-23";
    unfillable = true;
    return "";
  });
  return unfillable ? null : filled;
}

function sweptRoutes(): { routePath: string; requestPath: string }[] {
  const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "config/route-access-manifest.json"), "utf8"));
  const seen = new Set<string>();
  const routes: { routePath: string; requestPath: string }[] = [];
  for (const route of manifest.routes as { id: string; auth: string }[]) {
    const [method, rest] = route.id.split(" ");
    const routePath = rest.replace(/#\d+$/, "");
    if (method !== "GET" || route.auth !== "session" || !routePath.includes(":")) continue;
    if (EXCLUDED_PATTERNS.some((pattern) => pattern.test(routePath)) || seen.has(routePath)) continue;
    const requestPath = foreignRequestPath(routePath);
    if (!requestPath) continue;
    seen.add(routePath);
    routes.push({ routePath, requestPath });
  }
  return routes;
}

async function valueFor(client: PoolClient, column: Column): Promise<unknown> {
  const type = column.data_type;
  if (/char|text/.test(type)) return MARKER.slice(0, column.character_maximum_length ?? MARKER.length);
  if (/int|numeric|double|real/.test(type)) return 1;
  if (type === "boolean") return false;
  if (type === "date" || type.startsWith("timestamp")) return new Date();
  if (/json/.test(type)) return {};
  if (type === "uuid") return "00000000-0000-4000-8000-000000000011";
  if (type === "ARRAY") return [];
  if (type === "USER-DEFINED") {
    const { rows } = await client.query<{ label: string }>(
      `SELECT e.enumlabel AS label FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
        WHERE t.typname = $1 ORDER BY e.enumsortorder LIMIT 1`,
      [column.udt_name]
    );
    return rows[0]?.label;
  }
  return undefined;
}

/**
 * Inserts one foreign row (ID FOREIGN_ID) into every company-owned table that
 * accepts generic values, parents before children. Rows a check constraint or
 * trigger refuses are skipped; returns the tables that hold a foreign row.
 */
async function seedForeignCompany(w: FactoryWorld): Promise<{ companyId: number; tables: Set<string> }> {
  const { client } = w;
  const companyId = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency)
     VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${MARKER}${w.tag}`.slice(0, 40)]
  );
  const { rows: tableRows } = await client.query<{ table_name: string }>(`
    SELECT c.table_name FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
     WHERE c.table_schema = 'public' AND c.column_name = 'company_id'
       AND EXISTS (SELECT 1 FROM information_schema.columns i
                    WHERE i.table_schema = 'public' AND i.table_name = c.table_name
                      AND i.column_name = 'id' AND i.data_type IN ('integer', 'bigint'))
     ORDER BY 1`);
  const seeded = new Set<string>(["companies"]);
  const pending = tableRows.map((row) => row.table_name);
  for (let progress = true; progress;) {
    progress = false;
    for (const table of [...pending]) {
      const insert = await genericInsert(client, table, companyId, seeded);
      if (!insert) continue;
      await client.query("SAVEPOINT foreign_row");
      try {
        await client.query(insert.text, insert.values);
        await client.query("RELEASE SAVEPOINT foreign_row");
        seeded.add(table);
        pending.splice(pending.indexOf(table), 1);
        progress = true;
      } catch {
        await client.query("ROLLBACK TO SAVEPOINT foreign_row");
      }
    }
  }
  seeded.delete("companies");
  return { companyId, tables: seeded };
}

async function genericInsert(client: PoolClient, table: string, companyId: number, seeded: Set<string>) {
  const { rows: columns } = await client.query<Column>(
    `SELECT column_name, data_type, udt_name, is_nullable, column_default, character_maximum_length
       FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
    [table]
  );
  const { rows: foreignKeys } = await client.query<{ column_name: string; ref_table: string; ref_column: string }>(
    `SELECT kcu.column_name, ccu.table_name AS ref_table, ccu.column_name AS ref_column
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
       JOIN information_schema.constraint_column_usage ccu
         ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public' AND tc.table_name = $1`,
    [table]
  );
  const references = new Map(foreignKeys.map((key) => [key.column_name, key]));
  const names: string[] = [];
  const values: unknown[] = [];
  for (const column of columns) {
    const name = column.column_name;
    const reference = references.get(name);
    let value: unknown;
    if (name === "id") value = FOREIGN_ID;
    else if (name === "company_id") value = companyId;
    else if (reference) {
      if (column.is_nullable === "YES") continue;
      if (reference.ref_table === "companies") value = companyId;
      else if (reference.ref_column === "id" && seeded.has(reference.ref_table)) value = FOREIGN_ID;
      else return null;
    } else if (column.is_nullable === "NO" && column.column_default == null) {
      value = await valueFor(client, column);
      if (value === undefined) return null;
    } else if (/char|text/.test(column.data_type) && DESCRIPTIVE_COLUMN.test(name)) {
      value = MARKER.slice(0, column.character_maximum_length ?? MARKER.length);
    } else continue;
    names.push(`"${name}"`);
    values.push(value);
  }
  return {
    text: `INSERT INTO "${table}" (${names.join(", ")}) VALUES (${values.map((_, i) => `$${i + 1}`).join(", ")})`,
    values,
  };
}

describe("foreign-record read sweep", () => {
  it("builds request paths only for parameters it can fill", () => {
    expect(foreignRequestPath("/api/suppliers/:id")).toBe(`/api/suppliers/${FOREIGN_ID}`);
    expect(foreignRequestPath("/api/x/:containerId/lines/:lineId")).toBe(`/api/x/${FOREIGN_ID}/lines/${FOREIGN_ID}`);
    expect(foreignRequestPath("/api/payroll/:year/:month")).toBe("/api/payroll/2026/12");
    expect(foreignRequestPath("/api/stock/barcode/:barcode")).toBeNull();
    expect(foreignRequestPath("/api/users/:userId")).toBeNull();
  });

  it("never returns another company's record for its ID", { timeout: 600_000 }, () =>
    withFactoryWorld(async (w) => {
      const foreign = await seedForeignCompany(w);
      // Enough of the schema must hold a foreign row for the sweep to mean anything.
      for (const table of ["suppliers", "customers", "stock_items", "locations", "ledger_accounts", "containers"]) {
        expect(foreign.tables, `no foreign row in ${table}`).toContain(table);
      }
      expect(foreign.tables.size).toBeGreaterThan(200);

      // Positive control: the same lookup for a record of the Admin's own
      // company returns its marker, so a missing marker means scoping worked.
      const ownSupplier = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, $3, 'own@example.test') RETURNING id`,
        [w.companyId, `${w.tag}S`, `${MARKER} own`]
      );
      const own = await w.agent.get(`/api/suppliers/${ownSupplier}`);
      expect(own.status).toBe(200);
      expect(own.text).toContain(MARKER);

      const routes = sweptRoutes();
      expect(routes.length).toBeGreaterThan(250);
      const leaks: string[] = [];
      const statuses = new Map<number, number>();
      for (const route of routes) {
        // Each request runs in its own savepoint, so a route that fails a
        // query (or writes) cannot abort or change what later routes see.
        await w.q("SAVEPOINT sweep_request");
        const res = await w.agent
          .get(route.requestPath)
          .timeout(REQUEST_TIMEOUT_MS)
          .ok(() => true);
        await w.q("ROLLBACK TO SAVEPOINT sweep_request");
        statuses.set(res.status, (statuses.get(res.status) ?? 0) + 1);
        if ((res.text ?? "").includes(MARKER)) leaks.push(`${res.status} GET ${route.routePath}`);
      }
      expect(leaks, "routes that returned the foreign company's record").toEqual([]);
      // The sweep reached the handlers rather than being turned away wholesale.
      expect(statuses.get(401) ?? 0).toBe(0);
      expect((statuses.get(200) ?? 0) + (statuses.get(404) ?? 0)).toBeGreaterThan(routes.length / 2);
    })
  );
});
