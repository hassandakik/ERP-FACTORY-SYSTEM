import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resultRows, firstRow } from "../../../lib/queryResult";

export type ActiveCutoverLock = {
  id: number;
  sourceCompanyId: number;
  targetCompanyId: number;
  status: "prepared" | "active";
  preparedAt: string | null;
  activatedAt: string | null;
  rollbackDeadline: string | null;
};

let lockCache: { expiresAt: number; locks: ActiveCutoverLock[] } | null = null;

export function invalidateCutoverLockCache(): void {
  lockCache = null;
}

async function loadActiveLocks(): Promise<ActiveCutoverLock[]> {
  if (lockCache && lockCache.expiresAt > Date.now()) return lockCache.locks;
  const result = await db.execute(sql`
    SELECT id, source_company_id, target_company_id, status,
           prepared_at, activated_at, rollback_deadline
    FROM sp_migration_cutovers
    WHERE status IN ('prepared', 'active')
    ORDER BY id DESC
  `);
  const locks = resultRows(result).map((row) => ({
    id: Number(row.id),
    sourceCompanyId: Number(row.source_company_id),
    targetCompanyId: Number(row.target_company_id),
    status: row.status,
    preparedAt: row.prepared_at ?? null,
    activatedAt: row.activated_at ?? null,
    rollbackDeadline: row.rollback_deadline ?? null,
  })) as ActiveCutoverLock[];
  lockCache = { expiresAt: Date.now() + 3000, locks };
  return locks;
}

export async function getCompanyCutoverLock(companyId: number): Promise<ActiveCutoverLock | null> {
  const locks = await loadActiveLocks();
  return (
    locks.find(
      (lock) => lock.sourceCompanyId === companyId || (lock.status === "prepared" && lock.targetCompanyId === companyId)
    ) ?? null
  );
}

export async function getLiveCutover(sourceId: number, targetId: number): Promise<Record<string, unknown> | null> {
  const result = await db.execute(sql`
    SELECT * FROM sp_migration_cutovers
    WHERE source_company_id = ${sourceId}
      AND target_company_id = ${targetId}
      AND status IN ('prepared', 'active')
    ORDER BY id DESC
    LIMIT 1
  `);
  return firstRow(result) ?? null;
}
