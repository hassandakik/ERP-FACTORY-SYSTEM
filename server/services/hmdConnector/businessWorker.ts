import { and, eq, or } from "drizzle-orm";
import { factoryWorkers as w, insertFactoryWorkerSchema } from "@shared/schema";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { writeDaybookEntry } from "../factory/factoryDaybookWriter";
import { companyBusinessDate } from "../accounting/companyBusinessDate";

export const workerSchemas = {
  create: closedObject({
    employeeCode: { type: "string", minLength: 1, maxLength: 50 },
    fullName: { type: "string", minLength: 1, maxLength: 200 },
  }),
  delete: closedObject({ workerId: { type: "integer", minimum: 1, maximum: 2147483647 } }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function unused(db: PoolClient, row: typeof w.$inferSelect) {
  const created = await db.query(
    "select 1 from audit_log where company_id=$1 and record_id=$2 and table_name='hmd_factory_workers' and action='create' limit 1",
    [row.companyId, row.id]
  );
  if (!created.rowCount) reject();
  const used = await db.query(
    `select 1 from factory_bales where company_id=$1 and (finalized_by=$2 or worker_name=$3)
 union all select 1 from factory_payrolls where company_id=$1 and worker_id=$2
 union all select 1 from factory_attendance where company_id=$1 and worker_id=$2
 union all select 1 from factory_worker_advances where company_id=$1 and worker_id=$2
 union all select 1 from factory_worker_deductions where company_id=$1 and worker_id=$2
 union all select 1 from worker_bonuses where company_id=$1 and worker_id=$2 limit 1`,
    [row.companyId, row.id, row.fullName]
  );
  if (
    used.rowCount ||
    [
      row.baseSalary,
      row.perBaleRate,
      row.perKgRate,
      row.hourlyRate,
      row.weeklySalary,
      row.biWeeklySalary,
      row.overtimeRate,
      row.transportAllowance,
    ].some((v) => Number(v) !== 0)
  )
    reject();
}
export async function workerPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: "create" | "delete",
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const day = await companyBusinessDate(companyId, tx);
  const { workerId, fullName, employeeCode } = input as { workerId: number; fullName: string; employeeCode: string };
  const create =
    action === "create"
      ? insertFactoryWorkerSchema.parse({ companyId, fullName, employeeCode, dateJoined: day, numberOfChildren: 0 })
      : null;
  await db.query("select pg_advisory_xact_lock(hashtext('factory-worker-master'),$1::integer)", [companyId]);
  const scope = and(
    eq(w.companyId, companyId),
    create ? or(eq(w.fullName, fullName), eq(w.employeeCode, employeeCode)) : eq(w.id, workerId)
  );
  const [before] = await tx.select().from(w).where(scope).for("update");
  const invalidWorkerState = () =>
    create ? before || !fullName.trim() || !employeeCode.trim() : !before?.active || before.dateJoined !== day;
  if (invalidWorkerState()) reject();
  if (!create) await unused(db, before);
  const summary = {
    employeeCode: create?.employeeCode ?? before.employeeCode,
    fullName: create?.fullName ?? before.fullName,
    day,
    effect: create ? "create without pay rates" : "permanently delete unused same-day connector worker",
  };
  async function apply() {
    const [row] = create ? await tx.insert(w).values(create).returning() : await tx.delete(w).where(scope).returning();
    if (!row || row.fullName !== summary.fullName || row.employeeCode !== summary.employeeCode) reject();
    if (create)
      await writeDaybookEntry(tx, {
        companyId,
        txDate: day,
        txType: "WORKER_CREATED",
        referenceId: row.id,
        referenceTable: "factory_workers",
        description: row.fullName + " (" + row.employeeCode + ")",
        createdBy: userId,
      });
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action,
        tableName: "hmd_factory_workers",
        recordId: row.id,
        recordIdentifier: row.fullName,
        changes: { employeeCode: { old: before?.employeeCode ?? null, new: create ? row.employeeCode : null } },
      },
      tx
    );
    return "worker-" + action + "-" + companyId + "-" + row.id;
  }
  return { summary, revision: JSON.stringify(before ?? null), apply };
}
