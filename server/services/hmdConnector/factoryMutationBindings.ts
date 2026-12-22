import type { PhysicalEvidence } from "./modulePhysical";
import { sameEffect } from "./effectRevision";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import type { DbTransaction } from "../../db";
import {
  attendanceWorkerConflict,
  loadAttendanceSheet,
  saveAttendanceBatchTx,
} from "../../routes/factory-attendance/factoryAttendanceDailyBatch";
import { factoryAttendanceToday } from "../../routes/factory/attendanceEditPolicy";
import { writeAuditEvent } from "../audit/auditService";
import { factoryAttendance } from "@shared/schema";
import type { FactoryBinding } from "hmd-system-connector/factory";

const SYSTEM_WRITE_ROLES = new Set(["Admin", "Developer"]);

type ConnectorActor = { employeeId: string };
type AttendanceRequest = { workerId: number; date: string };
type AttendanceSetRequest = AttendanceRequest & {
  deviceEvidenceId?: string;
  status: "Present" | "Absent" | "Late" | "Half Day" | "Leave";
  expectedRevision: string;
  notes: string;
};
type AttendanceState = {
  active: boolean;
  notes: string;
  recordId: number | null;
  revision: string;
  status: string;
};

function asClient(context: unknown): PoolClient {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return context as PoolClient;
}

function asTransaction(context: unknown): DbTransaction {
  return connectorTransaction(asClient(context));
}

function revision(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

async function authorizeFactory(context: unknown, actor: ConnectorActor, companyId: number): Promise<boolean> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId <= 0) return false;
  const result = await asClient(context).query<{ active: boolean; role: string; pos_view_only: boolean | null }>(
    `SELECT u.active,r.role,r.pos_view_only
       FROM users u JOIN user_company_roles r ON r.user_id=u.id AND r.company_id=$2
      WHERE u.id=$1 ORDER BY r.id LIMIT 1`,
    [actor.employeeId, companyId]
  );
  const row = result.rows[0];
  return row?.active === true && row.pos_view_only !== true && SYSTEM_WRITE_ROLES.has(row.role);
}

async function attendanceState(
  context: unknown,
  companyId: number,
  request: AttendanceRequest,
  lock = false
): Promise<AttendanceState> {
  if (lock) {
    await asClient(context).query("SELECT pg_advisory_xact_lock($1::integer,$2::integer)", [
      companyId,
      request.workerId,
    ]);
  }
  const sheet = await loadAttendanceSheet(asTransaction(context), companyId, request.date);
  const worker = sheet.workers.find((candidate) => candidate.id === request.workerId);
  if (!worker) throw new Error("HMD attendance worker unavailable");
  const row = sheet.attendance.find((candidate) => candidate.workerId === request.workerId);
  const status = row?.status ?? "Absent";
  const notes = row?.notes ?? "";
  return {
    active: worker.active,
    notes,
    recordId: row?.id ?? null,
    revision: revision({
      companyId,
      workerId: request.workerId,
      date: request.date,
      status,
      notes,
      shift: row?.shift ?? null,
      active: worker.active,
    }),
    status,
  };
}

function attendanceEffect(companyId: number, request: AttendanceSetRequest, before: AttendanceState) {
  if (request.date !== factoryAttendanceToday()) throw new Error("HMD attendance date unavailable");
  if (before.revision !== request.expectedRevision) throw new Error("HMD attendance revision changed");
  if (!before.active && request.status !== "Absent") throw new Error("HMD inactive attendance is read only");
  if (before.status === request.status && before.notes === request.notes)
    throw new Error("HMD attendance already matches");
  return {
    companyId,
    revision: request.expectedRevision,
    sourceKey: `attendance:${companyId}:${request.workerId}:${request.date}:${request.expectedRevision}`,
    workerId: request.workerId,
    date: request.date,
    before: before.recordId === null ? "missing" : before.status,
    after: request.status,
    active: before.active,
    notes: request.notes,
  };
}

/** Canonical Factory bindings reviewed for the pinned HMD connector revision. */
export function createHmdFactoryMutationBindings(input: {
  erpCommit: string;
  physicalEvidence?: PhysicalEvidence;
}): readonly FactoryBinding<unknown>[] {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  const review = input.erpCommit.slice(0, 12);
  return [
    attendanceReadBinding(review),
    attendanceSetBinding(review, input.physicalEvidence),
  ] as readonly FactoryBinding<unknown>[];
}

function attendanceSetBinding(review: string, source?: PhysicalEvidence) {
  const device = attendanceDevice(source);
  return Object.freeze({
    key: "attendance_set",
    reviewId: `erp-factory-attendance-set-${review}`,
    authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
      authorizeFactory(context, actor, companyId),
    async plan(context: unknown, _actor: ConnectorActor, companyId: number, request: AttendanceSetRequest) {
      await device(context, _actor, companyId, request, false);
      return {
        status: "ready",
        effect: attendanceEffect(companyId, request, await attendanceState(context, companyId, request)),
      };
    },
    async applyTx(
      context: unknown,
      actor: ConnectorActor,
      companyId: number,
      plan: { request: AttendanceSetRequest; effect: unknown },
      _idempotencyKey: string
    ) {
      if (!(await authorizeFactory(context, actor, companyId))) throw new Error("HMD access revoked");
      const tx = asTransaction(context);
      const before = await attendanceState(context, companyId, plan.request, true);
      const effect = attendanceEffect(companyId, plan.request, before);
      if (!sameEffect(effect, plan.effect)) throw new Error("HMD attendance plan changed");
      await device(context, actor, companyId, plan.request, true);
      await writeAttendance(tx, companyId, actor, plan);
      const [persisted] = await tx
        .select()
        .from(factoryAttendance)
        .where(
          and(
            eq(factoryAttendance.companyId, companyId),
            eq(factoryAttendance.workerId, plan.request.workerId),
            eq(factoryAttendance.attendanceDate, plan.request.date)
          )
        )
        .limit(1);
      if (!persisted || persisted.status !== plan.request.status || (persisted.notes ?? "") !== plan.request.notes) {
        throw new Error("HMD attendance read-back mismatch");
      }
      await writeAuditEvent(
        {
          userId: actor.employeeId,
          username: "hmd-connector",
          companyId,
          action: "update",
          tableName: "factory_attendance",
          recordId: persisted.id,
          recordIdentifier: `${plan.request.workerId}:${plan.request.date}`,
          changes: {
            status: { old: before.recordId === null ? null : before.status, new: plan.request.status },
            notes: { old: before.recordId === null ? null : before.notes, new: plan.request.notes },
            sourceRevision: { new: plan.request.expectedRevision },
          },
        },
        tx
      );
      return { receiptId: `factory-attendance-${persisted.id}`, effect };
    },
  });
}

function attendanceReadBinding(review: string) {
  return Object.freeze({
    key: "attendance_read",
    reviewId: `erp-factory-attendance-read-${review}`,
    authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
      authorizeFactory(context, actor, companyId),
    async read(context: unknown, _actor: ConnectorActor, companyId: number, request: AttendanceRequest) {
      const state = await attendanceState(context, companyId, request);
      return {
        companyId,
        revision: state.revision,
        workerId: request.workerId,
        date: request.date,
        status: state.status,
        active: state.active,
      };
    },
  });
}

function attendanceDevice(source?: PhysicalEvidence) {
  async function device(context: unknown, actor: ConnectorActor, c: number, r: AttendanceSetRequest, consume: boolean) {
    if (!r.deviceEvidenceId) return;
    const db = asClient(context);
    const e = await source?.lock(db, r.deviceEvidenceId);
    if (
      e?.kind !== "attendance" ||
      e.employeeId !== actor.employeeId ||
      e.companyId !== c ||
      !matchesAttendance(e, r) ||
      e.revision !== r.expectedRevision ||
      !(e.expiresAt > Date.now())
    )
      throw Error("Invalid attendance evidence");
    if (consume) await consumeEvidence(db, r.deviceEvidenceId);
  }

  async function consumeEvidence(
    db: ReturnType<typeof asClient>,
    id: NonNullable<AttendanceSetRequest["deviceEvidenceId"]>
  ) {
    if (!(await source?.consume(db, id))) throw Error("Attendance evidence reused");
  }
  return device;
}

async function writeAttendance(
  tx: ReturnType<typeof asTransaction>,
  companyId: number,
  actor: ConnectorActor,
  plan: { request: AttendanceSetRequest }
) {
  const record = {
    workerId: plan.request.workerId,
    attendanceDate: plan.request.date,
    status: plan.request.status,
    notes: plan.request.notes,
  };
  const conflict = await attendanceWorkerConflict(tx, companyId, [record]);
  if (conflict) throw new Error(conflict.message);
  await saveAttendanceBatchTx(tx, {
    companyId,
    records: [record],
    approvedBy: null,
    requesterId: actor.employeeId,
    requesterName: "hmd-connector",
    now: new Date(),
  });
}
function matchesAttendance(e: { workerId: unknown; date: unknown }, r: AttendanceSetRequest) {
  return e.workerId === r.workerId && e.date === r.date && r.status === "Present";
}
