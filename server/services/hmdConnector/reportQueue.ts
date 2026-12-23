import type { PoolClient } from "pg";
import type { Actor, Intent, PolicyPort } from "hmd-system-connector/security";
import type { isolatedIdentity } from "./isolatedIdentity";

// The queue exposes metadata only. Review and decision still require
// independent browser proofs and fresh checks by the security kernel.
type Pending = {
  cursor: string;
  approvalId: string;
  payload: { status: string; actor: Actor; intent: Intent; expiresAt: number };
};
export async function pendingReports(
  db: PoolClient,
  companyId: number,
  reviewer: string,
  {
    policy,
    identity,
    mine,
    cursor = "",
  }: { policy: PolicyPort<PoolClient>; identity: ReturnType<typeof isolatedIdentity>; mine: boolean; cursor?: string }
) {
  if (cursor && !/^[a-f0-9]{64}$/.test(cursor)) throw Error("Invalid queue cursor");
  const { rows } = await db.query<Pending>(
    `select a.record_key "approvalId",a.payload,encode(sha256(convert_to(a.record_key,'UTF8')),'hex') as cursor from hmd_connector_security_records a
 join hmd_connector_security_records e on e.namespace='enrollment' and e.record_key=a.payload#>>'{actor,employeeId}' and e.payload->>'enabled'='true' and e.payload->>'epoch'=a.payload#>>'{actor,enrollmentEpoch}'
 join hmd_connector_security_records f on f.namespace='family' and f.record_key=a.payload#>>'{actor,familyId}' and f.payload->>'revoked'='false' and (f.payload->>'expiresAt')::bigint>$2 and f.payload->>'employeeId'=e.record_key
 where a.namespace='approval' and (a.payload->>'status'='pending' or ($5 and a.payload->>'status'='approved')) and a.payload#>>'{intent,companyId}'=$1
 and a.payload#>>'{intent,operationId}' like 'phase11.report.%' and (a.payload->>'expiresAt')::bigint>$2 and (e.record_key=$3)=$5 and encode(sha256(convert_to(a.record_key,'UTF8')),'hex')>$4
 order by cursor limit 26`,
    [String(companyId), Date.now(), reviewer, cursor, mine]
  );
  const items = [];
  for (const {
    approvalId,
    payload: { actor, intent, expiresAt, status },
  } of rows.slice(0, 25)) {
    const member = await identity.readEmployee(db, actor.employeeId);
    if (
      member?.authEpoch !== actor.authEpoch ||
      !(await policy.allowOperation(db, actor, intent)) ||
      (!mine && !(await policy.allowApproval(db, reviewer, actor, intent)))
    )
      continue;
    items.push({ status, approvalId, operationId: intent.operationId, requestedBy: actor.employeeId, expiresAt });
  }
  return { items, next: rows.length > 25 ? rows[24].cursor : null };
}
