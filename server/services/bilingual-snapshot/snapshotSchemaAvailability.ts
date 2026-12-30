import { sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import { logger } from "../../lib/logger";
import type { FactoryBilingualSnapshotTarget } from "./snapshotTargetScopeGuard";
import {
  FACTORY_BILINGUAL_SNAPSHOT_TARGETS,
  assertIdentifier,
  referencedTables,
} from "./factoryBilingualSnapshotServiceHelpers";

type SnapshotSchemaAvailability = Map<string, Set<string>>;
let snapshotSchemaAvailabilityPromise: Promise<SnapshotSchemaAvailability> | null = null;

/**
 * The old runtime check issued one information_schema query plus one to_regclass
 * query for every dependency of every target. A single write could therefore do
 * 60-80 schema-probe queries before touching business rows. The schema is stable
 * for the lifetime of a server process, so load all relevant table/column names
 * once and reuse the in-memory capability map until restart/deploy.
 */
async function loadSnapshotSchemaAvailability(
  executor: DatabaseOrTransaction = db
): Promise<SnapshotSchemaAvailability> {
  if (snapshotSchemaAvailabilityPromise) return snapshotSchemaAvailabilityPromise;

  const tableNames = new Set<string>();
  for (const item of FACTORY_BILINGUAL_SNAPSHOT_TARGETS) {
    for (const relation of referencedTables(item)) tableNames.add(assertIdentifier(relation));
  }
  const tableList = sql.join(
    [...tableNames].sort().map((name) => sql`${name}`),
    sql`, `
  );

  snapshotSchemaAvailabilityPromise = executor
    .execute(
      sql`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name IN (${tableList})
      `
    )
    .then((result) => {
      const availability: SnapshotSchemaAvailability = new Map();
      for (const row of result.rows as Array<{ table_name?: string; column_name?: string }>) {
        if (!row.table_name || !row.column_name) continue;
        const columns = availability.get(row.table_name) ?? new Set<string>();
        columns.add(row.column_name);
        availability.set(row.table_name, columns);
      }
      return availability;
    })
    .catch((error) => {
      snapshotSchemaAvailabilityPromise = null;
      throw error;
    });

  return snapshotSchemaAvailabilityPromise;
}

/** The target's column and every table it reads exist in this database. */
export async function targetExists(
  item: FactoryBilingualSnapshotTarget,
  executor: DatabaseOrTransaction = db
): Promise<boolean> {
  try {
    const availability = await loadSnapshotSchemaAvailability(executor);
    if (!availability.get(item.table)?.has(item.arabicColumn)) return false;
    return referencedTables(item).every((relation) => availability.has(relation));
  } catch (error) {
    logger.error("Factory bilingual schema check failed", {
      module: "factory-bilingual-snapshot",
      table: item.table,
      arabicColumn: item.arabicColumn,
      dependencies: referencedTables(item),
      error,
    });
    return false;
  }
}
