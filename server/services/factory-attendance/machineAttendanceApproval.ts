import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import {
  employeeAttendance,
  factoryAttendance,
  factoryAttendanceDevices,
  factoryAttendanceShiftDays,
  factoryPayrolls,
} from "@shared/schema";
import type { Database, DbTransaction } from "../../db";
import type {
  MachineAttendanceRow,
  MachineDayApproval,
  MachineDayStatus,
  MachineReviewInput,
  OfficialMachineStatus,
} from "@shared/factoryMachineAttendanceContract";
import { writeAuditEvent } from "../audit";
import { AttendanceDeviceError } from "./deviceManagement";
import { loadMachineAttendanceReport } from "./machineAttendanceReport";
import { lockMachineAttendanceCompany, type ReviewActor } from "./machineScheduleService";

const days = factoryAttendanceShiftDays;
const approvableStatuses = new Set<string>(["Present", "Late", "Half Day", "Absent", "Leave", "Rest", "Holiday"]);
const isApprovable = (status: MachineDayStatus): status is MachineDayApproval["status"] =>
  approvableStatuses.has(status);

export async function lockAttendanceDevicesForReview(tx: DbTransaction, companyId: number) {
  await tx
    .select({ id: factoryAttendanceDevices.id })
    .from(factoryAttendanceDevices)
    .where(eq(factoryAttendanceDevices.companyId, companyId))
    .orderBy(asc(factoryAttendanceDevices.id))
    .for("update");
}

async function attachOfficialAttendance(
  tx: DbTransaction,
  companyId: number,
  day: typeof days.$inferSelect,
  status: OfficialMachineStatus,
  notes: string
) {
  if (day.workerId !== null) {
    const [inserted] = await tx
      .insert(factoryAttendance)
      .values({
        companyId,
        workerId: day.workerId,
        attendanceDate: day.workDate,
        shift: day.shiftName,
        status,
        notes,
      })
      .onConflictDoNothing({ target: [factoryAttendance.workerId, factoryAttendance.attendanceDate] })
      .returning({ id: factoryAttendance.id });
    if (inserted) return inserted.id;
    const [prior] = await tx
      .select({ id: factoryAttendance.id, status: factoryAttendance.status })
      .from(factoryAttendance)
      .where(
        and(
          eq(factoryAttendance.companyId, companyId),
          eq(factoryAttendance.workerId, day.workerId),
          eq(factoryAttendance.attendanceDate, day.workDate)
        )
      )
      .for("update")
      .limit(1);
    if (!prior || prior.status !== status)
      throw new AttendanceDeviceError("Official worker attendance changed; review again", 409);
    return prior.id;
  }
  if (day.employeeId === null) throw new AttendanceDeviceError("Missing person");
  const [inserted] = await tx
    .insert(employeeAttendance)
    .values({
      companyId,
      employeeId: day.employeeId,
      attendanceDate: day.workDate,
      status,
      notes,
    })
    .onConflictDoNothing({ target: [employeeAttendance.employeeId, employeeAttendance.attendanceDate] })
    .returning({ id: employeeAttendance.id });
  if (inserted) return inserted.id;
  const [prior] = await tx
    .select({ id: employeeAttendance.id, status: employeeAttendance.status })
    .from(employeeAttendance)
    .where(
      and(
        eq(employeeAttendance.companyId, companyId),
        eq(employeeAttendance.employeeId, day.employeeId),
        eq(employeeAttendance.attendanceDate, day.workDate)
      )
    )
    .for("update")
    .limit(1);
  if (!prior || prior.status !== status)
    throw new AttendanceDeviceError("Official employee attendance changed; review again", 409);
  return prior.id;
}

type ApprovalStatus = MachineDayApproval["status"];
type SelectedDay = typeof days.$inferSelect;
type CoveringPayroll = { workerId: number; start: string; end: string };

/** Payrolls of the selected workers that touch the period, locked while the days are approved. */
async function lockCoveringPayrolls(
  tx: DbTransaction,
  companyId: number,
  selected: readonly SelectedDay[],
  from: string,
  to: string
): Promise<CoveringPayroll[]> {
  const workerIds = [...new Set(selected.flatMap((day) => (day.workerId === null ? [] : [day.workerId])))];
  return workerIds.length
    ? await tx
        .select({
          workerId: factoryPayrolls.workerId,
          start: factoryPayrolls.periodStart,
          end: factoryPayrolls.periodEnd,
        })
        .from(factoryPayrolls)
        .where(
          and(
            eq(factoryPayrolls.companyId, companyId),
            inArray(factoryPayrolls.workerId, workerIds),
            lte(factoryPayrolls.periodStart, to),
            gte(factoryPayrolls.periodEnd, from)
          )
        )
        .for("update")
    : [];
}

/** Refuses anything that is not exactly the evidence the reviewer saw; returns the status to record. */
function approvableStatus(
  day: SelectedDay,
  row: MachineAttendanceRow,
  fingerprint: string | undefined,
  approveAbsences: boolean,
  payrolls: readonly CoveringPayroll[]
): ApprovalStatus {
  if (!row.canApprove || row.fingerprint !== fingerprint) {
    throw new AttendanceDeviceError("Attendance changed or is not ready: " + row.name + " / " + row.date, 409);
  }
  const status = row.calculation.status;
  if (!isApprovable(status)) throw new AttendanceDeviceError("Unresolved attendance cannot be approved", 409);
  if (status === "Absent" && !approveAbsences) {
    throw new AttendanceDeviceError("Absences require explicit confirmation after reconciling all device records", 409);
  }
  const covered = payrolls.some(
    (payroll) => payroll.workerId === day.workerId && payroll.start <= day.workDate && payroll.end >= day.workDate
  );
  if (covered) {
    throw new AttendanceDeviceError(
      "Existing payroll covers " + row.name + " / " + row.date + "; no changes made",
      409
    );
  }
  return status;
}

async function recordApproval(
  tx: DbTransaction,
  companyId: number,
  actor: ReviewActor,
  day: SelectedDay,
  evidence: MachineDayApproval,
  approvedAt: Date
) {
  const { approvedBy } = evidence;
  await tx
    .update(days)
    .set({ approvedBy, approvedAt, approval: evidence, updatedAt: approvedAt })
    .where(and(eq(days.companyId, companyId), eq(days.id, day.id)));
  await writeAuditEvent(
    {
      ...actor,
      companyId,
      action: "update",
      tableName: "factory_attendance_shift_days",
      recordId: day.id,
      changes: {
        approvedBy: { new: approvedBy },
        status: { new: evidence.status },
        officialAttendanceId: { new: evidence.officialAttendanceId },
        regularMinutes: { new: evidence.calculation.regularMinutes },
        overtimeMinutes: { new: evidence.calculation.overtimeMinutes },
        evidence: { new: evidence.fingerprint },
        workDate: { new: day.workDate },
      },
    },
    tx
  );
}

export async function approveMachineAttendance(
  db: Database,
  companyId: number,
  actor: ReviewActor,
  approvedBy: string,
  input: MachineReviewInput,
  authorizedDates: readonly string[]
) {
  if (input.companyId !== companyId || input.confirmNoMissingUploads !== true || !input.reviews.length) {
    throw new AttendanceDeviceError("Confirm terminal reconciliation in this Factory before approval");
  }
  const ids = input.reviews.map((row) => row.scheduleId);
  if (new Set(ids).size !== ids.length) throw new AttendanceDeviceError("Duplicate approval selection");
  return db.transaction(async (tx) => {
    await lockMachineAttendanceCompany(tx, companyId);
    await lockAttendanceDevicesForReview(tx, companyId);
    const selected = await tx
      .select()
      .from(days)
      .where(and(eq(days.companyId, companyId), inArray(days.id, ids)))
      .orderBy(asc(days.id))
      .for("update");
    if (selected.length !== ids.length) throw new AttendanceDeviceError("Attendance selection not found", 404);
    if (selected.some((day) => !authorizedDates.includes(day.workDate)))
      throw new AttendanceDeviceError("Date changed; review again", 409);
    const dates = selected.map((day) => day.workDate).sort();
    const report = await loadMachineAttendanceReport(tx, companyId, dates[0], dates[dates.length - 1], {
      includePickers: false,
    });
    const byId = new Map(report.rows.map((row) => [row.id, row]));
    const expected = new Map(input.reviews.map((row) => [row.scheduleId, row.fingerprint]));
    const payrolls = await lockCoveringPayrolls(tx, companyId, selected, dates[0], dates[dates.length - 1]);
    const now = new Date();
    let approved = 0;
    let alreadyApproved = 0;
    for (const day of selected) {
      const row = byId.get(day.id);
      if (!row) throw new AttendanceDeviceError("Review is missing", 409);
      if (day.approval) {
        if (row.changedAfterApproval || day.approval.fingerprint !== expected.get(day.id)) {
          throw new AttendanceDeviceError("Approved evidence changed; resolve manually", 409);
        }
        alreadyApproved++;
        continue;
      }
      const status = approvableStatus(day, row, expected.get(day.id), input.approveAbsences, payrolls);
      const note = "Machine attendance approved; review #" + day.id;
      const officialAttendanceId =
        status === "Rest" || status === "Holiday"
          ? null
          : await attachOfficialAttendance(tx, companyId, day, status, note);
      const evidence: MachineDayApproval = {
        fingerprint: row.fingerprint,
        status,
        calculation: row.calculation,
        officialAttendanceId,
        approvedBy,
        approvedAt: now.toISOString(),
        verifiedNoMissingUploads: true,
      };
      await recordApproval(tx, companyId, actor, day, evidence, now);
      approved++;
    }
    return { approved, alreadyApproved };
  });
}

export async function getMachineReviewDates(db: Database, companyId: number, scheduleIds: number[]): Promise<string[]> {
  const selected = await db
    .select({ date: days.workDate })
    .from(days)
    .where(and(eq(days.companyId, companyId), inArray(days.id, scheduleIds)));
  if (selected.length !== scheduleIds.length) throw new AttendanceDeviceError("Attendance review not found", 404);
  return selected.map((row) => row.date);
}
