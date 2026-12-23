/**
 * Generic company rows for sweep tests: one row with a chosen ID in every
 * company-owned table that accepts generic values.
 *
 * Tables are found in the database catalog (base tables with company_id and
 * an integer id). Each row gets the chosen ID, the given company, the same ID
 * for required references to tables already seeded, simple values for other
 * required columns and the marker in required and descriptive text columns.
 * Parents are seeded before children; a row a check constraint or trigger
 * refuses is skipped. Run inside a rolled-back transaction only.
 */
import type { PoolClient } from "pg";

export interface GenericRowOptions {
  /** ID given to every row, and used for references between them. */
  id: number;
  /** Text written into required and descriptive text columns. */
  marker: string;
}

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

async function valueFor(client: PoolClient, column: Column, marker: string): Promise<unknown> {
  const type = column.data_type;
  if (/char|text/.test(type)) return marker.slice(0, column.character_maximum_length ?? marker.length);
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

/** Seeds the rows for one company; returns the tables that now hold a row with the ID. */
export async function seedGenericCompanyRows(
  client: PoolClient,
  companyId: number,
  options: GenericRowOptions
): Promise<Set<string>> {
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
  const schema = await readSchema(client, pending);
  for (let progress = true; progress;) {
    progress = false;
    for (const table of [...pending]) {
      const insert = await genericInsert(
        client,
        table,
        companyId,
        seeded,
        schema.columns.filter((c) => c.table_name === table),
        schema.foreignKeys.filter((k) => k.table_name === table),
        options
      );
      if (!insert) continue;
      await client.query("SAVEPOINT generic_row");
      try {
        await client.query(insert.text, insert.values);
        await client.query("RELEASE SAVEPOINT generic_row");
        seeded.add(table);
        pending.splice(pending.indexOf(table), 1);
        progress = true;
      } catch {
        await client.query("ROLLBACK TO SAVEPOINT generic_row");
        await client.query("RELEASE SAVEPOINT generic_row");
      }
    }
  }
  seeded.delete("companies");
  return seeded;
}

interface ForeignKey {
  table_name: string;
  column_name: string;
  ref_table: string;
  ref_column: string;
}

// Schema metadata stays constant while the fixture retries inserts in dependency order.
async function readSchema(client: PoolClient, tables: string[]) {
  const { rows: columns } = await client.query<Column & { table_name: string }>(
    `SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default, character_maximum_length
       FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ANY($1::text[]) ORDER BY ordinal_position`,
    [tables]
  );
  const { rows: foreignKeys } = await client.query<ForeignKey>(
    `SELECT tc.table_name, kcu.column_name, ccu.table_name AS ref_table, ccu.column_name AS ref_column
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema AND kcu.table_name = tc.table_name
       JOIN information_schema.constraint_column_usage ccu
         ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public' AND tc.table_name = ANY($1::text[])`,
    [tables]
  );
  return { columns, foreignKeys };
}

async function genericInsert(
  client: PoolClient,
  table: string,
  companyId: number,
  seeded: Set<string>,
  columns: Column[],
  foreignKeys: ForeignKey[],
  { id, marker }: GenericRowOptions
) {
  const references = new Map(foreignKeys.map((key) => [key.column_name, key]));
  const names: string[] = [];
  const values: unknown[] = [];
  for (const column of columns) {
    const name = column.column_name;
    const reference = references.get(name);
    let value: unknown;
    if (name === "id") value = id;
    else if (name === "company_id") value = companyId;
    else if (reference) {
      if (column.is_nullable === "YES") continue;
      if (reference.ref_table === "companies") value = companyId;
      else if (reference.ref_column === "id" && seeded.has(reference.ref_table)) value = id;
      else return null;
    } else if (column.is_nullable === "NO" && column.column_default == null) {
      value = await valueFor(client, column, marker);
      if (value === undefined) return null;
    } else if (/char|text/.test(column.data_type) && DESCRIPTIVE_COLUMN.test(name)) {
      value = marker.slice(0, column.character_maximum_length ?? marker.length);
    } else continue;
    names.push(`"${name}"`);
    values.push(value);
  }
  return {
    text: `INSERT INTO "${table}" (${names.join(", ")}) VALUES (${values.map((_, i) => `$${i + 1}`).join(", ")})`,
    values,
  };
}
