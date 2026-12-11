// Extracted from ./maintenancePurgeOldSoftDeletes.ts
import type { PoolClient } from "pg";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";

export type MixBatchReferenceCounts = {
  own_sources: number;
  downstream_sources: number;
  daily_usages: number;
  carry_forward_children: number;
  pressing_batches: number;
  bales: number;
  waste_entries: number;
};

type DatabaseErrorMetadata = {
  code?: string;
  constraint?: string;
  table?: string;
  column?: string;
  detail?: string;
};

const PURGE_SAVEPOINT = "soft_delete_purge_unit";

export function extractDatabaseErrorMetadata(error: unknown): DatabaseErrorMetadata {
  const metadata: DatabaseErrorMetadata = {};
  let current: unknown = error;
  const seen = new Set<object>();

  for (let depth = 0; depth < 6; depth += 1) {
    if (typeof current !== "object" || current === null || seen.has(current)) break;
    seen.add(current);
    const record = current as Record<string, unknown>;

    for (const field of ["code", "constraint", "table", "column", "detail"] as const) {
      const value = record[field];
      if (typeof value === "string" && value.length > 0) metadata[field] = value;
    }

    current = record.cause;
  }

  return metadata;
}

export async function runIsolatedPurgeUnit(
  client: PoolClient,
  label: string,
  action: () => Promise<void>
): Promise<boolean> {
  await client.query(`SAVEPOINT ${PURGE_SAVEPOINT}`);
  try {
    await action();
    await client.query(`RELEASE SAVEPOINT ${PURGE_SAVEPOINT}`);
    return true;
  } catch (err: unknown) {
    await client.query(`ROLLBACK TO SAVEPOINT ${PURGE_SAVEPOINT}`);
    await client.query(`RELEASE SAVEPOINT ${PURGE_SAVEPOINT}`);
    const databaseError = extractDatabaseErrorMetadata(err);
    logger.error("[Purge] Isolated purge unit failed; retained its rows and continuing.", {
      label,
      error: getErrorMessage(err),
      dbErrorCode: databaseError.code,
      dbConstraint: databaseError.constraint,
      dbTable: databaseError.table,
      dbColumn: databaseError.column,
      dbDetail: databaseError.detail,
    });
    return false;
  }
}
