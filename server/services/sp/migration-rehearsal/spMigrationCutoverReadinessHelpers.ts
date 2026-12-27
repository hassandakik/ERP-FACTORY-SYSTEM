// Extracted from ./spMigrationCutoverReadiness.ts
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { pn } from "./spMigrationRehearsalCommonHelpers";
import { resultRows, firstRow } from "../../../lib/queryResult";
import type { LocationMapRow } from "./spMigrationCutoverReadinessTypes";

export async function resolveTargetLocation(
  sourceId: number,
  targetId: number,
  sourceLocationId: number | null
): Promise<LocationMapRow | null> {
  if (!sourceLocationId) {
    const unassigned = await db.execute(sql`
      SELECT id FROM locations
      WHERE company_id = ${targetId} AND code = 'UNASSIGNED' AND deleted_at IS NULL
      LIMIT 1
    `);
    const row = firstRow(unassigned);
    return row
      ? {
          sourceLocationId: null,
          targetLocationId: pn(row.id),
          sourceCode: null,
          sourceName: "Unassigned",
          method: "unassigned",
        }
      : null;
  }

  const sourceResult = await db.execute(sql`
    SELECT id, code, name
    FROM locations
    WHERE id = ${sourceLocationId} AND company_id = ${sourceId} AND deleted_at IS NULL
    LIMIT 1
  `);
  const source = firstRow<{ code: string | null; name: string | null }>(sourceResult);
  if (!source) return null;

  if (source.code) {
    const byCode = await db.execute(sql`
      SELECT id FROM locations
      WHERE company_id = ${targetId} AND code = ${source.code} AND deleted_at IS NULL
      LIMIT 1
    `);
    if (firstRow(byCode)) {
      return {
        sourceLocationId,
        targetLocationId: pn(firstRow(byCode)?.id),
        sourceCode: source.code,
        sourceName: source.name,
        method: "code",
      };
    }
  }

  const byName = await db.execute(sql`
    SELECT id FROM locations
    WHERE company_id = ${targetId} AND lower(name) = lower(${source.name}) AND deleted_at IS NULL
    ORDER BY id ASC
    LIMIT 2
  `);
  const rows = resultRows(byName);
  if (rows.length === 1) {
    return {
      sourceLocationId,
      targetLocationId: pn(rows[0].id),
      sourceCode: source.code,
      sourceName: source.name,
      method: "name",
    };
  }
  return null;
}

export async function resolveTargetLedgerAccount(
  sourceAccountId: number | null,
  targetId: number
): Promise<number | null> {
  if (!sourceAccountId) return null;
  const sourceResult = await db.execute(sql`
    SELECT code, name, account_type, sub_type
    FROM ledger_accounts
    WHERE id = ${sourceAccountId} AND deleted_at IS NULL
    LIMIT 1
  `);
  const source = firstRow<{
    code: string | null;
    name: string | null;
    account_type: string | null;
    sub_type: string | null;
  }>(sourceResult);
  if (!source) return null;

  if (source.sub_type) {
    const bySubtype = await db.execute(sql`
      SELECT id FROM ledger_accounts
      WHERE company_id = ${targetId} AND sub_type = ${source.sub_type} AND deleted_at IS NULL
      LIMIT 1
    `);
    if (firstRow(bySubtype)) return pn(resultRows(bySubtype)[0].id);
  }
  if (source.code) {
    const byCode = await db.execute(sql`
      SELECT id FROM ledger_accounts
      WHERE company_id = ${targetId} AND lower(code) = lower(${source.code}) AND deleted_at IS NULL
      LIMIT 1
    `);
    if (firstRow(byCode)) return pn(resultRows(byCode)[0].id);
  }
  const byName = await db.execute(sql`
    SELECT id FROM ledger_accounts
    WHERE company_id = ${targetId}
      AND lower(name) = lower(${source.name})
      AND account_type = ${source.account_type}
      AND deleted_at IS NULL
    ORDER BY id ASC
    LIMIT 2
  `);
  const rows = resultRows(byName);
  return rows.length === 1 ? pn(rows[0].id) : null;
}
