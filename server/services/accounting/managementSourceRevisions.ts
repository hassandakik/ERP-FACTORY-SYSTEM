import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction, type DbTransaction } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { companyBusinessDate } from "./companyBusinessDate";
import { companyClosedThroughTx, VoucherCorrectionError } from "./voucherCorrection";
import { writeAuditEvent } from "../audit";
import { lockCompanyShared } from "../../lib/companyLocks";
export const MANAGEMENT_SOURCE_MODULE = "ERP_MANAGEMENT_SOURCE_CORRECTION";
export type ManagementSourceKind = "payroll" | "container-charge" | "container-line";
export type SourceActor = { userId: string; username: string; role: string };
export type SourceRevision<T> = {
  revision: number;
  originalVoucherId: number;
  voucherId: number | null;
  date: string;
  payload: T;
  reason: string;
};
export function sourceRefuse(message: string): never {
  throw new VoucherCorrectionError(409, "MANAGEMENT_SOURCE_REVIEW_REQUIRED", message);
}
export async function readSourceRevisions<T>(
  executor: DatabaseOrTransaction,
  companyId: number,
  kind: ManagementSourceKind,
  sourceId: number
): Promise<SourceRevision<T>[]> {
  return (await readSourceRevisionsOf<T>(executor, companyId, kind, [sourceId])).get(sourceId) ?? [];
}
/** The revisions of each given source, oldest first; a source never corrected has no entry. */
export async function readSourceRevisionsOf<T>(
  executor: DatabaseOrTransaction,
  companyId: number,
  kind: ManagementSourceKind,
  sourceIds: number[]
): Promise<Map<number, SourceRevision<T>[]>> {
  if (sourceIds.length === 0) return new Map();
  const result = await executor.execute<
    SourceRevision<T> & { sourceId: number }
  >(sql`SELECT source_id AS "sourceId",revision,original_voucher_id AS "originalVoucherId",correction_voucher_id AS "voucherId",posting_date::text AS date,payload,reason
 FROM erp_management_source_revisions WHERE company_id=${companyId} AND source_kind=${kind} AND source_id IN (${sql.join(sourceIds, sql`,`)}) ORDER BY source_id,revision`);
  const revisions = new Map<number, SourceRevision<T>[]>();
  for (const { sourceId, ...revision } of result.rows) {
    const known = revisions.get(Number(sourceId));
    if (known) known.push(revision);
    else revisions.set(Number(sourceId), [revision]);
  }
  return revisions;
}
export type SourceCorrectionStart = {
  companyId: number;
  kind: ManagementSourceKind;
  id: number;
  actor: SourceActor;
  reason: string;
  expectedRevision: number;
};
function assertSourceCorrectionActor(actor: SourceActor) {
  if (!hasRolePermission(actor.role, "company.privileged") || !actor.userId)
    throw new VoucherCorrectionError(
      403,
      "MANAGEMENT_SOURCE_FORBIDDEN",
      "An authorized administrator must post the correction."
    );
}
function isPositiveSafeInteger(value: number) {
  return Number.isSafeInteger(value) && value > 0;
}
function assertSourceCorrectionInput(id: number, reason: string, expectedRevision: number) {
  const validRevision = Number.isSafeInteger(expectedRevision) && expectedRevision >= 0;
  const validReason = Boolean(reason?.trim()) && reason.length <= 1000;
  if (!isPositiveSafeInteger(id) || !validRevision || !validReason)
    sourceRefuse("A valid source, reviewed revision and reason are required.");
}
export async function beginSourceCorrection(tx: DbTransaction, options: SourceCorrectionStart) {
  const { companyId, kind, id, actor, reason, expectedRevision } = options;
  assertSourceCorrectionActor(actor);
  assertSourceCorrectionInput(id, reason, expectedRevision);
  await assertTransactionCompanyScope(tx, companyId);
  await lockCompanyShared(tx, "closedPeriod", companyId);
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${"management-source:" + companyId + ":" + kind + ":" + id}))`
  );
  const [c] = (await tx.execute(sql`SELECT company_type,base_currency FROM companies WHERE id=${companyId}`)).rows;
  if (c?.company_type !== "erp" || c.base_currency !== "USD")
    sourceRefuse("Only USD ERP source corrections are supported.");
  const through = await companyClosedThroughTx(tx, companyId),
    date = await companyBusinessDate(companyId, tx);
  if (!through || date <= through)
    sourceRefuse("An active closed period and current open accounting date are required.");
  return { through, date };
}
export function checkSourceRevision(revisions: readonly SourceRevision<unknown>[], expected: number) {
  if ((revisions.at(-1)?.revision ?? 0) !== expected)
    throw new VoucherCorrectionError(409, "STALE_DOCUMENT", "Refresh the source correction before posting.");
}
export async function recordSourceRevision(
  tx: DbTransaction,
  p: {
    companyId: number;
    kind: ManagementSourceKind;
    id: number;
    revision: number;
    originalVoucherId: number;
    voucherId: number | null;
    date: string;
    payload: object;
    actor: SourceActor;
    reason: string;
  }
) {
  await tx.execute(sql`INSERT INTO erp_management_source_revisions(company_id,source_kind,source_id,revision,original_voucher_id,correction_voucher_id,posting_date,payload,actor_id,reason)
 VALUES(${p.companyId},${p.kind},${p.id},${p.revision},${p.originalVoucherId},${p.voucherId},${p.date}::date,${JSON.stringify(p.payload)}::jsonb,${p.actor.userId},${p.reason})`);
  await writeAuditEvent(
    {
      companyId: p.companyId,
      userId: p.actor.userId,
      username: p.actor.username,
      action: "adjust",
      tableName:
        p.kind === "payroll" ? "erp_payroll_runs" : p.kind === "container-line" ? "purchase_orders" : "vouchers",
      recordId: p.id,
      reason: p.reason,
      changes: {
        correction: { new: { revision: p.revision, voucherId: p.voucherId, date: p.date } },
        items: { new: p.payload },
      },
    },
    tx
  );
}
export async function hasManagementSourceHistory(
  executor: DatabaseOrTransaction = db,
  companyId: number,
  voucherId: number
) {
  const r = await executor.execute(
    sql`SELECT 1 FROM erp_management_source_revisions WHERE company_id=${companyId} AND (original_voucher_id=${voucherId} OR correction_voucher_id=${voucherId}) LIMIT 1`
  );
  return r.rows.length > 0;
}
/** One database transaction owned by the service layer for a source correction. */
export function runSourceCorrection<T>(work: (tx: DbTransaction) => Promise<T>): Promise<T> {
  return db.transaction(work);
}
