// Extracted from ./dependentDeletedItemPermanentRoutes.ts
import { logger } from "../../lib/logger";

export type RestrictiveReference = {
  schema_name: string;
  table_name: string;
  column_name: string;
  column_not_null: boolean;
  constraint_name: string;
};

export type DatabaseErrorMetadata = {
  message?: string;
  code?: string;
  constraint?: string;
  table?: string;
  column?: string;
  detail?: string;
};

export function executeRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (typeof result === "object" && result !== null && "rows" in result) {
    const rows = (result as { rows?: unknown }).rows;
    return Array.isArray(rows) ? (rows as T[]) : [];
  }
  return [];
}

export function extractDatabaseErrorMetadata(error: unknown): DatabaseErrorMetadata {
  const metadata: DatabaseErrorMetadata = {};
  let current: unknown = error;
  const seen = new Set<object>();

  for (let depth = 0; depth < 6; depth += 1) {
    if (typeof current !== "object" || current === null || seen.has(current)) break;
    seen.add(current);
    const record = current as Record<string, unknown>;

    for (const field of ["message", "code", "constraint", "table", "column", "detail"] as const) {
      const value = record[field];
      if (typeof value === "string" && value.length > 0) metadata[field] = value;
    }

    current = record.cause;
  }

  return metadata;
}

/** Logs a failed cleanup with the database error details found on it (or its causes). */
export function logPermanentDeleteFailure(
  error: unknown,
  type: string,
  itemId: number,
  companyId: number
): DatabaseErrorMetadata {
  const databaseError = extractDatabaseErrorMetadata(error);
  logger.error("Permanent deleted-item cleanup failed", {
    error,
    type,
    itemId,
    companyId,
    dbErrorCode: databaseError.code,
    dbConstraint: databaseError.constraint,
    dbTable: databaseError.table,
    dbColumn: databaseError.column,
    dbDetail: databaseError.detail,
  });
  return databaseError;
}
