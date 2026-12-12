import { readdirSync } from "fs";
import path from "path";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import * as serverStockTables from "../server/services/inventory/canonicalStockMovementTables";

// Audit item 4.4: every database table has exactly one Drizzle definition.
// This loads every module under shared/schema (and the server module that used
// to redeclare the stock journal) and groups the PgTable objects they export
// by table name. Two distinct objects for one name means a second definition
// has crept back in; import the canonical one instead.
const schemaRoot = path.resolve(import.meta.dirname, "../shared/schema");

function schemaModules(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return schemaModules(full);
    return entry.name.endsWith(".ts") ? [full] : [];
  });
}

async function tableObjectsByName(): Promise<Map<string, Set<PgTable>>> {
  const byName = new Map<string, Set<PgTable>>();
  const modules: Record<string, unknown>[] = [serverStockTables];
  for (const file of schemaModules(schemaRoot)) modules.push(await import(file));
  for (const mod of modules) {
    for (const value of Object.values(mod)) {
      if (!is(value, PgTable)) continue;
      const name = getTableConfig(value).name;
      const set = byName.get(name) ?? new Set<PgTable>();
      set.add(value);
      byName.set(name, set);
    }
  }
  return byName;
}

describe("one Drizzle definition per table", () => {
  it("no table name is declared by two different table objects", async () => {
    const byName = await tableObjectsByName();
    expect(byName.size).toBeGreaterThan(400);
    const duplicated = [...byName].filter(([, objects]) => objects.size > 1).map(([name]) => name);
    expect(duplicated).toEqual([]);
  });

  it("the legacy suppliers export is the company-scoped definition", () => {
    expect(schema.suppliers).toBe(companyScopedSuppliers);
    expect(getTableConfig(schema.suppliers).columns.map((c) => c.name)).toContain("company_id");
  });

  it("the public factory tables carry the translated name columns", () => {
    const columns = (table: PgTable) => getTableConfig(table).columns.map((c) => c.name);
    expect(columns(schema.factoryBaleProducts)).toEqual(
      expect.arrayContaining(["name_ar", "name_fr", "description_ar", "description_fr"])
    );
    expect(columns(schema.factoryCategories)).toEqual(expect.arrayContaining(["name_ar", "name_fr"]));
    expect(columns(schema.factoryBales)).toEqual(expect.arrayContaining(["product_name_ar", "category_ar"]));
    expect(serverStockTables.canonicalStockMovements).toBe(schema.canonicalStockMovements);
  });
});
