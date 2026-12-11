import { sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import type { CanonicalErpPosition } from "../../helpers/readCanonicalErpNetPosition";

export type ManagementLockEvent = {
  revision: number;
  lockedThrough: string | null;
  baseline: CanonicalErpPosition | null;
  snapshotHash: string | null;
  actorId: string;
  reason: string;
  createdAt: string;
};

export async function readManagementLockState(
  companyId: number,
  executor: DatabaseOrTransaction = db
): Promise<ManagementLockEvent | null> {
  const result = await executor.execute(sql`
    SELECT revision,locked_through::text AS "lockedThrough",baseline,
      snapshot_hash AS "snapshotHash",actor_id AS "actorId",reason,created_at::text AS "createdAt"
    FROM public.erp_management_period_events WHERE company_id=${companyId}
    ORDER BY revision DESC LIMIT 1
  `);
  return (result.rows[0] as unknown as ManagementLockEvent | undefined) ?? null;
}
