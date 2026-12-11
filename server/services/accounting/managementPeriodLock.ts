import { createHash } from "node:crypto";
import { db, pool } from "../../db";
import { sql } from "drizzle-orm";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { readCanonicalErpNetPosition } from "../../helpers/readCanonicalErpNetPosition";
import { readManagementLockState } from "./managementPeriodLockState";
import { companyBusinessDate } from "./companyBusinessDate";
import { HttpError } from "../../lib/httpError";
import { writeAuditEvent } from "../audit";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { CanonicalErpPosition } from "../../helpers/readCanonicalErpNetPosition";

function canonical(value: unknown): unknown {
  if (Array.isArray(value))
    return value.map(canonical).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)])
    );
  return value;
}

export function managementSnapshotHash(report: CanonicalErpPosition): string {
  // Hash financially relevant report content. Exclude render-time/cache metadata.
  const full = report as unknown as Record<string, unknown>;
  const data = {
    forUs: report.forUs,
    onUs: report.onUs,
    netPosition: report.netPosition,
    income: full.income,
    expenses: full.expenses,
    erpReconciliation: full.erpReconciliation,
    stockAdjustmentNet: full.stockAdjustmentNet,
    notInLedger: report.notInLedger,
  };
  return createHash("sha256")
    .update(JSON.stringify(canonical(data)))
    .digest("hex");
}
function assertDate(value: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value + "T00:00:00Z")) ||
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value
  )
    throw new HttpError(400, "A valid management lock date is required");
}
async function requireErp(companyId: number) {
  const row = (await db.execute(sql`SELECT company_type FROM companies WHERE id=${companyId}`)).rows[0];
  if (row?.company_type !== "erp")
    throw new HttpError(409, "Management period lock is available only for ERP companies");
}
async function preview(companyId: number, date: string) {
  assertDate(date);
  await requireErp(companyId);
  if (date >= (await companyBusinessDate(companyId)))
    throw new HttpError(400, "Lock a completed business day, not today or a future date");
  const snapshot = await readCanonicalErpNetPosition(companyId, date, true);
  const full = snapshot as unknown as Record<string, unknown>;
  if (
    full.reportTotalsProvisional === true ||
    (full.currencyRevaluation as { reportTotalsProvisional?: boolean } | undefined)?.reportTotalsProvisional === true
  )
    throw new HttpError(409, "The dated report contains provisional currency totals");
  const hash = managementSnapshotHash(snapshot);
  return { lockedThrough: date, snapshot, snapshotHash: hash };
}

export interface ManagementPeriodRequest {
  action: "preview" | "lock" | "reopen";
  date?: string;
  expectedRevision?: number;
  expectedSnapshotHash?: string;
  reason?: string | null;
}
type ManagementActor = { userId: string; username: string; role?: string };
type ManagementLockState = Awaited<ReturnType<typeof readManagementLockState>>;
type ManagementProposal = Awaited<ReturnType<typeof preview>>;

async function previewManagementPeriod(companyId: number, input: ManagementPeriodRequest) {
  if (!input.date) throw new HttpError(400, "Choose the closing date");
  const [current, proposal] = await Promise.all([readManagementLockState(companyId), preview(companyId, input.date)]);
  return { current, ...proposal };
}

function assertManagementChangeInput(actor: ManagementActor, input: ManagementPeriodRequest): string {
  if (input.action === "reopen" && !hasRolePermission(actor.role, "system.admin"))
    throw new HttpError(403, "Only system administrators can reopen a management lock");
  const reason = input.reason?.trim();
  if (!reason || !actor.userId) throw new HttpError(400, "An authenticated actor and reason are required");
  if (!Number.isSafeInteger(input.expectedRevision) || Number(input.expectedRevision) < 0)
    throw new HttpError(400, "Refresh the management lock before saving");
  return reason;
}

/** Pin all report reads and the audit/event write to one transaction holding the exclusive lock. */
async function withPinnedManagementLock<T>(companyId: number, work: () => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.current_company_id',$1,true)", [String(companyId)]);
    await client.query("SELECT pg_advisory_xact_lock(74122,$1)", [companyId]);
    const result = await runWithPinnedDbClient(client, work);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function readLockProposal(
  companyId: number,
  input: ManagementPeriodRequest,
  current: ManagementLockState
): Promise<ManagementProposal | null> {
  if (input.action !== "lock") return null;
  if (!input.date) throw new HttpError(400, "Choose the closing date");
  if (current?.lockedThrough && input.date <= current.lockedThrough)
    throw new HttpError(409, "Extend the lock to a later date or reopen it explicitly");
  const proposal = await preview(companyId, input.date);
  if (proposal.snapshotHash !== input.expectedSnapshotHash)
    throw new HttpError(409, "The financial snapshot changed. Preview and review it again.");
  return proposal;
}

async function recordManagementPeriodEvent(p: {
  companyId: number;
  actor: ManagementActor;
  revision: number;
  reason: string;
  current: ManagementLockState;
  proposal: ManagementProposal | null;
}) {
  const { companyId, actor, revision, reason, current, proposal } = p;
  await db.transaction(async (tx) => {
    await tx.execute(sql`
          INSERT INTO public.erp_management_period_events
            (company_id,revision,locked_through,baseline,snapshot_hash,actor_id,reason)
          VALUES(${companyId},${revision},${proposal?.lockedThrough ?? null}::date,
            ${proposal ? JSON.stringify(proposal.snapshot) : null}::jsonb,${proposal?.snapshotHash ?? null},${actor.userId},${reason})
        `);
    await writeAuditEvent(
      {
        companyId,
        userId: actor.userId,
        username: actor.username,
        action: "settings_change",
        tableName: "erp_management_period_events",
        recordId: revision,
        reason,
        changes: {
          managementLock: { old: current?.lockedThrough ?? null, new: proposal?.lockedThrough ?? null },
          netPositionBaseline: { new: proposal?.snapshot.netPosition ?? null },
          snapshotHash: { new: proposal?.snapshotHash ?? null },
        },
      },
      tx
    );
  });
}

async function applyManagementPeriodChange(
  companyId: number,
  actor: ManagementActor,
  input: ManagementPeriodRequest,
  reason: string
) {
  await requireErp(companyId);
  const current = await readManagementLockState(companyId);
  if ((current?.revision ?? 0) !== input.expectedRevision)
    throw new HttpError(409, "The lock changed; refresh and review the latest snapshot");
  const revision = (current?.revision ?? 0) + 1;
  if (input.action === "reopen" && !current?.lockedThrough) throw new HttpError(409, "No active management lock");
  const proposal = await readLockProposal(companyId, input, current);
  await recordManagementPeriodEvent({ companyId, actor, revision, reason, current, proposal });
  return { current: await readManagementLockState(companyId), vouchersPosted: 0 };
}

export async function changeManagementPeriod(
  companyId: number,
  actor: ManagementActor,
  input: ManagementPeriodRequest
) {
  if (!hasRolePermission(actor.role, "company.privileged"))
    throw new HttpError(403, "Only authorized company administrators can manage the posting lock");
  if (input.action === "preview") return previewManagementPeriod(companyId, input);
  const reason = assertManagementChangeInput(actor, input);
  return withPinnedManagementLock(companyId, () => applyManagementPeriodChange(companyId, actor, input, reason));
}
