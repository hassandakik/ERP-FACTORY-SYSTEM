import { manualAttendanceNote } from "./automaticAbsence";
// Extracted from ./registerFactoryAttendanceDailyRoutes.ts (daily attendance sheet read and bulk save).
import type { Database, DatabaseOrTransaction, DbTransaction } from "../../db";
import { eq, and, inArray } from "drizzle-orm";
import { factoryAttendance, factoryWorkers } from "@shared/schema";
import { logAudit } from "../helpers/auditWriteAdapter";
import type { AttendanceApprover } from "../factory/attendanceEditPolicy";
import { defined } from "@shared/defined";

export type AttendanceBatchRecord = {
  workerId: number;
  attendanceDate: string;
  shift?: string;
  status: string;
  notes?: string;
};

/** Who saved the batch and the shared timestamp of every row. */
export type AttendanceBatchSave = {
  companyId: number;
  records: AttendanceBatchRecord[];
  approvedBy: AttendanceApprover | null;
  requesterId: string;
  requesterName: string;
  now: Date;
};

const allowedStatuses = new Set(["Present", "Absent", "Late", "Half Day", "Leave"]);

/**
 * Returns ALL workers (active + inactive) with the active flag so the
 * frontend can split them for the two-sheet Excel export while still only
 * showing active workers in the UI, merged with that date's attendance.
 */
export async function loadAttendanceSheet(db: DatabaseOrTransaction, companyId: number, date: string) {
  const workers = await db
    .select({
      id: factoryWorkers.id,
      fullName: factoryWorkers.fullName,
      employeeCode: factoryWorkers.employeeCode,
      department: factoryWorkers.department,
      position: factoryWorkers.position,
      shiftType: factoryWorkers.shiftType,
      active: factoryWorkers.active,
    })
    .from(factoryWorkers)
    .where(eq(factoryWorkers.companyId, companyId))
    .orderBy(factoryWorkers.fullName);

  if (workers.length === 0) return { workers: [], attendance: [] };

  const workerIds = workers.map((w) => w.id);

  const existing = await db
    .select()
    .from(factoryAttendance)
    .where(
      and(
        eq(factoryAttendance.companyId, companyId),
        eq(factoryAttendance.attendanceDate, date),
        inArray(factoryAttendance.workerId, workerIds)
      )
    );

  return { workers, attendance: existing };
}

function isInvalidAttendanceRecord(record: AttendanceBatchRecord) {
  return (
    !Number.isSafeInteger(record?.workerId) ||
    record.workerId <= 0 ||
    !allowedStatuses.has(record?.status) ||
    (record?.notes !== undefined && (typeof record.notes !== "string" || record.notes.length > 4000)) ||
    (record?.shift !== undefined && (typeof record.shift !== "string" || record.shift.length > 50))
  );
}

/** The 400 answer for a malformed batch (size, record values, duplicate worker/date), or null. */
export function attendanceBatchError(records: AttendanceBatchRecord[]) {
  if (!Array.isArray(records) || !records.length || records.length > 500) {
    return "Provide 1–500 attendance records";
  }
  const seen = new Set<string>();
  for (const record of records) {
    if (isInvalidAttendanceRecord(record)) {
      return "Invalid attendance record";
    }
    const key = `${record.workerId}:${record.attendanceDate}`;
    if (seen.has(key)) return "Duplicate worker/date in attendance batch";
    seen.add(key);
  }
  return null;
}

/**
 * Every worker must belong to this factory company, and ordinary bulk saves
 * never overwrite an inactive period with Present (reactivation preserves
 * those historical Absent rows). Returns the refusal, or null.
 */
export async function attendanceWorkerConflict(
  db: DatabaseOrTransaction,
  companyId: number,
  records: AttendanceBatchRecord[]
): Promise<{ status: 400 | 409; message: string } | null> {
  const workerIds = [...new Set(records.map((record) => record.workerId))];
  const companyWorkers = await db
    .select({
      id: factoryWorkers.id,
      active: factoryWorkers.active,
      contractEndDate: factoryWorkers.contractEndDate,
    })
    .from(factoryWorkers)
    .where(and(eq(factoryWorkers.companyId, companyId), inArray(factoryWorkers.id, workerIds)));
  if (companyWorkers.length !== workerIds.length) {
    return { status: 400, message: "Attendance includes a worker outside this factory company" };
  }

  // Never allow ordinary bulk saves to overwrite an inactive period with
  // Present. Reactivation preserves those historical Absent rows.
  const workerById = new Map(companyWorkers.map((worker) => [worker.id, worker]));
  for (const record of records) {
    const worker = defined(workerById.get(record.workerId), "attendance worker");
    if (
      !worker.active &&
      worker.contractEndDate &&
      record.attendanceDate >= String(worker.contractEndDate).slice(0, 10) &&
      record.status !== "Absent"
    ) {
      return { status: 409, message: "Inactive worker dates must remain Absent" };
    }
  }
  return null;
}

async function upsertAttendanceRecord(tx: DbTransaction, companyId: number, record: AttendanceBatchRecord, now: Date) {
  await tx
    .insert(factoryAttendance)
    .values({
      companyId,
      workerId: record.workerId,
      attendanceDate: record.attendanceDate,
      shift: record.shift || null,
      status: record.status,
      notes: manualAttendanceNote(companyId, record.notes),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [factoryAttendance.workerId, factoryAttendance.attendanceDate],
      set: {
        status: record.status,
        shift: record.shift || null,
        notes: manualAttendanceNote(companyId, record.notes),
        updatedAt: now,
      },
    });
}

function attendanceChanged(before: typeof factoryAttendance.$inferSelect | undefined, record: AttendanceBatchRecord) {
  return (
    !before ||
    before.status !== record.status ||
    (before.notes || null) !== (record.notes || null) ||
    (before.shift || null) !== (record.shift || null)
  );
}

/** Upserts one record; an approved historical change is audited in the same transaction. */
async function saveAttendanceRecord(tx: DbTransaction, save: AttendanceBatchSave, record: AttendanceBatchRecord) {
  const { companyId, approvedBy, requesterId, requesterName, now } = save;
  const [before] = approvedBy
    ? await tx
        .select()
        .from(factoryAttendance)
        .where(
          and(
            eq(factoryAttendance.companyId, companyId),
            eq(factoryAttendance.workerId, record.workerId),
            eq(factoryAttendance.attendanceDate, record.attendanceDate)
          )
        )
        .limit(1)
    : [];

  await upsertAttendanceRecord(tx, companyId, record, now);

  // The audit event is committed with the historical attendance change.
  if (approvedBy && attendanceChanged(before, record)) {
    await logAudit(
      {
        userId: requesterId,
        username: requesterName,
        companyId,
        action: "update",
        tableName: "factory_attendance",
        recordId: before?.id ?? null,
        recordIdentifier: `${record.workerId}:${record.attendanceDate}`,
        changes: {
          status: { old: before?.status ?? null, new: record.status },
          notes: { old: before?.notes ?? null, new: record.notes || null },
          shift: { old: before?.shift ?? null, new: record.shift || null },
          approvedBy: { new: approvedBy.username },
          approvedByUserId: { new: approvedBy.id },
          authorizationMethod: { new: approvedBy.authorizationMethod },
          attendanceDate: { new: record.attendanceDate },
        },
      },
      tx
    );
  }
}

export async function saveAttendanceBatch(db: Database, save: AttendanceBatchSave) {
  await db.transaction((tx) => saveAttendanceBatchTx(tx, save));
}

/** Caller-owned variant used when idempotency and audit share the business transaction. */
export async function saveAttendanceBatchTx(tx: DbTransaction, save: AttendanceBatchSave) {
  for (const record of save.records) {
    await saveAttendanceRecord(tx, save, record);
  }
}
