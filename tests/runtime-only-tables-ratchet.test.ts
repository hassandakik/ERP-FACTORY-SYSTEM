/**
 * Ratchet on tables that the migrations create but shared/schema does not declare.
 *
 * The schema is owned by numbered migrations (migrations/manifest/schema.tsv is
 * the catalog they produce); shared/schema (Drizzle) is the typed query layer.
 * Tables missing from shared/schema are invisible to typed queries and to
 * drizzle-kit, which is why drizzle.config.ts filters push to declared tables.
 * This test keeps the gap from growing: a new undeclared table must be declared
 * in shared/schema instead, and a table that gets declared (or is no longer
 * created) must leave the runtime-only-tables section of config/ratchets.json.
 */
import { describe, it, expect } from "vitest";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";

import { readRatchet } from "../scripts/lib/ratchets.mjs";
import * as schema from "../shared/schema";
import { schemaManifest } from "./helpers/schemaManifest";

const baseline = readRatchet("runtime-only-tables") as {
  tables: string[];
};

/** Every public table the migrations create. */
function migratedTables(): Set<string> {
  return new Set(
    schemaManifest()
      .filter((entry) => entry.kind === "table" && entry.identity.startsWith("public."))
      .map((entry) => entry.identity.slice("public.".length).replace(/^"(.*)"$/, "$1"))
  );
}

describe("runtime-only tables", () => {
  it("only shrink: new tables are declared in shared/schema", () => {
    const schemaExports: unknown[] = Object.values(schema);
    const declared = new Set(
      schemaExports
        .filter((value): value is PgTable => value instanceof PgTable)
        .map((table) => getTableConfig(table).name)
    );
    const runtimeOnly = [...migratedTables()].filter((name) => !declared.has(name)).sort();
    const allowed = new Set(baseline.tables);

    const added = runtimeOnly.filter((name) => !allowed.has(name));
    expect(added, `Declare these tables in shared/schema: ${added.join(", ")}`).toEqual([]);

    const resolved = baseline.tables.filter((name) => !runtimeOnly.includes(name));
    expect(
      resolved,
      `These tables are now declared in shared/schema (or no longer created by migrations); remove them from the runtime-only-tables section of config/ratchets.json: ${resolved.join(", ")}`
    ).toEqual([]);
  });
});
