import { sql, type SQL } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import { logger } from "../../lib/logger";
import {
  bulkBaleScopeGuard,
  snapshotTargetScopeGuard,
  positiveScopeId,
  type FactoryBilingualSnapshotScope,
  type FactoryBilingualSnapshotTarget,
} from "./snapshotTargetScopeGuard";
import {
  FACTORY_BILINGUAL_SNAPSHOT_TARGETS,
  assertIdentifier,
  referencedTables,
} from "./factoryBilingualSnapshotServiceHelpers";
import { loadPropagatedProduct, onlyForProductCandidates, type PropagatedProduct } from "./productSnapshotCandidates";
export { FACTORY_BILINGUAL_SNAPSHOT_TARGETS } from "./factoryBilingualSnapshotServiceHelpers";
export type { FactoryBilingualSnapshotScope, FactoryBilingualSnapshotTarget } from "./snapshotTargetScopeGuard";

export interface FactoryBilingualSnapshotPlanRow {
  table: string;
  arabicColumn: string;
  missing: number;
  resolvable: number;
  orphaned: number;
  finalized: number;
}

export interface FactoryBilingualSnapshotPlan {
  companyId: number;
  totals: { missing: number; resolvable: number; orphaned: number; finalized: number };
  targets: FactoryBilingualSnapshotPlanRow[];
}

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

async function targetExists(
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

/** A developer-written fragment from the frozen target configuration (see FACTORY_BILINGUAL_SNAPSHOT_TARGETS). */
const configFragment = (expression: string): SQL => sql.raw(expression);

/** Finished documents, unless they are included; rows the database has locked are never written. */
function writableGuard(item: FactoryBilingualSnapshotTarget, includeFinalized: boolean | undefined): SQL {
  const locked = configFragment(item.lockedExpression ?? "false");
  if (includeFinalized) return sql`NOT (${locked})`;
  return sql`NOT (${configFragment(item.finalizedExpression ?? "false")}) AND NOT (${locked})`;
}

function resolverSql(item: FactoryBilingualSnapshotTarget): string {
  const productId = item.productIdExpression;
  const articleCode = item.articleCodeExpression;
  return `
    SELECT p.id, p.name_ar, c.name_ar AS category_name_ar
    FROM factory_bale_products p
    LEFT JOIN factory_categories c
      ON c.id=p.category_id AND c.company_id=p.company_id AND c.deleted_at IS NULL
    WHERE p.company_id=(${item.companyExpression})
      AND p.deleted_at IS NULL
      AND (
        ((${productId}) IS NOT NULL AND p.id=(${productId}))
        OR ((${productId}) IS NULL AND (${articleCode}) IS NOT NULL
          AND UPPER(BTRIM(p.article_code))=UPPER(BTRIM((${articleCode})::text)))
      )
    ORDER BY CASE WHEN p.id=(${productId}) THEN 0 ELSE 1 END
    LIMIT 1
  `;
}

function scalarResolver(item: FactoryBilingualSnapshotTarget, column: "name_ar" | "category_name_ar" | "id"): SQL {
  return sql`(SELECT r.${sql.identifier(column)} FROM LATERAL (${configFragment(resolverSql(item))}) r)`;
}

/** Company / product ids are bound parameters; still refuse anything that is not a positive safe integer. */
function requirePositiveId(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw Object.assign(new Error("FACTORY_BILINGUAL_ID_INVALID"), { label });
  return value;
}

function hasTargetScope(scope: FactoryBilingualSnapshotScope | undefined): boolean {
  if (!scope) return false;
  const { baleIds, ...ids } = scope;
  return Boolean(baleIds?.length) || Object.values(ids).some((value) => positiveScopeId(value) !== null);
}

function targetScopeGuard(
  item: FactoryBilingualSnapshotTarget,
  scope: FactoryBilingualSnapshotScope | undefined
): SQL | null {
  return bulkBaleScopeGuard(scope, item) ?? snapshotTargetScopeGuard(scope, item);
}

export async function buildFactoryBilingualSnapshotPlan(
  companyId: number,
  executor: DatabaseOrTransaction = db
): Promise<FactoryBilingualSnapshotPlan> {
  const targets: FactoryBilingualSnapshotPlanRow[] = [];
  for (const item of FACTORY_BILINGUAL_SNAPSHOT_TARGETS) {
    if (!(await targetExists(item, executor))) continue;
    const table = assertIdentifier(item.table);
    const ar = assertIdentifier(item.arabicColumn);
    const arColumn = sql`t.${sql.identifier(ar)}`;
    const finalized = configFragment(item.finalizedExpression ?? "false");
    const query = sql`
      SELECT
        COUNT(*) FILTER (WHERE NULLIF(BTRIM(${arColumn}), '') IS NULL)::int AS missing,
        COUNT(*) FILTER (WHERE NULLIF(BTRIM(${arColumn}), '') IS NULL AND r.id IS NOT NULL AND NULLIF(BTRIM(r.name_ar), '') IS NOT NULL)::int AS resolvable,
        COUNT(*) FILTER (WHERE NULLIF(BTRIM(${arColumn}), '') IS NULL AND (r.id IS NULL OR NULLIF(BTRIM(r.name_ar), '') IS NULL))::int AS orphaned,
        COUNT(*) FILTER (WHERE NULLIF(BTRIM(${arColumn}), '') IS NULL AND (${finalized}))::int AS finalized
      FROM ${sql.identifier(table)} t
      LEFT JOIN LATERAL (${configFragment(resolverSql(item))}) r ON true
      WHERE (${configFragment(item.companyExpression)})=${requirePositiveId(companyId, "companyId")}
    `;
    const result = await executor.execute(query);
    const row = (result.rows[0] ?? {}) as Record<string, number>;
    targets.push({
      table,
      arabicColumn: ar,
      missing: Number(row.missing ?? 0),
      resolvable: Number(row.resolvable ?? 0),
      orphaned: Number(row.orphaned ?? 0),
      finalized: Number(row.finalized ?? 0),
    });
  }
  return {
    companyId,
    totals: targets.reduce(
      (sum, row) => ({
        missing: sum.missing + row.missing,
        resolvable: sum.resolvable + row.resolvable,
        orphaned: sum.orphaned + row.orphaned,
        finalized: sum.finalized + row.finalized,
      }),
      { missing: 0, resolvable: 0, orphaned: 0, finalized: 0 }
    ),
    targets,
  };
}

/** True when the update would change the row: an unchanged snapshot is left alone, not rewritten. */
function snapshotDiffers(item: FactoryBilingualSnapshotTarget, current: SQL, name: SQL, category: SQL): SQL {
  const nameDiffers = sql`${current} IS DISTINCT FROM ${name}`;
  return item.table === "factory_bales"
    ? sql`(${nameDiffers} OR t.category_ar IS DISTINCT FROM ${category})`
    : nameDiffers;
}

async function applyTargets(
  companyId: number,
  options: {
    overwrite?: boolean;
    includeFinalized?: boolean;
    product?: PropagatedProduct;
    scope?: FactoryBilingualSnapshotScope;
  } = {},
  executor: DatabaseOrTransaction = db
): Promise<{ updated: number; byTable: Record<string, number> }> {
  let updated = 0;
  const byTable: Record<string, number> = {};
  const scoped = hasTargetScope(options.scope);

  for (const item of FACTORY_BILINGUAL_SNAPSHOT_TARGETS) {
    const scopeGuard = targetScopeGuard(item, options.scope);
    if (scoped && scopeGuard === null) continue;
    if (!(await targetExists(item, executor))) continue;

    const table = assertIdentifier(item.table);
    const ar = assertIdentifier(item.arabicColumn);
    const nameValue = scalarResolver(item, "name_ar");
    const categoryValue = scalarResolver(item, "category_name_ar");
    const resolvedId = scalarResolver(item, "id");
    const setCategory = table === "factory_bales" ? sql`, category_ar=${categoryValue}` : sql``;
    const missingGuard = options.overwrite ? sql`true` : sql`NULLIF(BTRIM(t.${sql.identifier(ar)}), '') IS NULL`;
    const rule = sql`(${configFragment(item.companyExpression)})=${requirePositiveId(companyId, "companyId")}
        AND ${missingGuard}
        AND ${writableGuard(item, options.includeFinalized)}
        AND ${scopeGuard ?? sql`true`}
        AND NULLIF(BTRIM(${nameValue}), '') IS NOT NULL`;
    // A propagated product rewrites only its own snapshots, and only those that differ.
    const rowGuard = options.product
      ? onlyForProductCandidates(
          item,
          {
            productId: configFragment(item.productIdExpression),
            articleCode: configFragment(item.articleCodeExpression),
          },
          options.product,
          sql`${resolvedId}=${options.product.id} AND ${snapshotDiffers(item, sql`t.${sql.identifier(ar)}`, nameValue, categoryValue)} AND ${rule}`
        )
      : rule;
    const query = sql`
      UPDATE ${sql.identifier(table)} t
      SET ${sql.identifier(ar)}=${nameValue}${setCategory}
      WHERE ${rowGuard}
    `;
    const result = await executor.execute(query);
    const count = Number(result.rowCount ?? 0);
    byTable[table] = count;
    updated += count;
  }
  return { updated, byTable };
}

export function applyFactoryBilingualSnapshotBackfill(
  companyId: number,
  options: { overwrite?: boolean; includeFinalized?: boolean } = {},
  executor: DatabaseOrTransaction = db
) {
  return applyTargets(companyId, options, executor);
}

export function applyFactoryBilingualSnapshotBackfillForScope(
  companyId: number,
  scope: FactoryBilingualSnapshotScope,
  executor: DatabaseOrTransaction = db
) {
  return applyTargets(companyId, { overwrite: false, includeFinalized: false, scope }, executor);
}

export async function propagateFactoryArabicCatalogChange(
  companyId: number,
  productId: number,
  executor: DatabaseOrTransaction = db
): Promise<{ updated: number; byTable: Record<string, number> }> {
  const product = await loadPropagatedProduct(executor, companyId, requirePositiveId(productId, "productId"));
  if (!product) return { updated: 0, byTable: {} };
  return applyTargets(companyId, { overwrite: true, includeFinalized: false, product }, executor);
}
