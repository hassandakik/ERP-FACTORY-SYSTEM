import { createHash } from "node:crypto";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { factoryAttendance, factoryWorkers } from "@shared/schema";
import {
  machineDate,
  type MachineAttendanceRow,
  type MachineDayCalculation,
} from "@shared/factoryMachineAttendanceContract";
import type { DatabaseOrTransaction, DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { loadMachineAttendanceReport } from "../factory-attendance/machineAttendanceReport";
import { lockAttendanceDevicesForReview } from "../factory-attendance/machineAttendanceApproval";
import { enumerateDates } from "../factory-attendance/machineDayCalculation";
import { PayrollServiceError } from "./payrollServiceError";
import { pcLocalMode } from "../../offline/pcLocal/pcLocalMode";
import type { MachinePayrollHours } from "../../routes/payroll/core/workerPayAmounts";

type Worker = typeof factoryWorkers.$inferSelect;
export type ApprovedMachinePayroll = {
  hours: MachinePayrollHours;
  attendance: { attendanceDate: string; status: string }[];
  fingerprint: string;
};

function refuse(worker: Worker, reason: string): never {
  throw new PayrollServiceError(409, worker.fullName + ": " + reason);
}

/** Only Hourly and Daily workers with a positive rate can be paid from machine hours. */
function machinePayBasis(worker: Worker): { frequency: string; hourly: boolean } {
  const frequency = worker.payFrequency || worker.salaryType || "Monthly";
  const hourly = frequency === "Hourly" || worker.salaryType === "Hourly";
  const daily =
    !hourly &&
    (frequency === "Daily" || worker.salaryType === "Daily") &&
    frequency !== "Weekly" &&
    frequency !== "Bi-Weekly";
  if (!worker.active) refuse(worker, "worker is inactive");
  if (!hourly && !daily)
    refuse(
      worker,
      "machine-hour payroll currently supports Hourly and Daily workers only; use the existing payroll mode for fixed salaries"
    );
  if (hourly && toMoney(worker.hourlyRate).lte(0)) refuse(worker, "set a positive hourly rate");
  if (daily && toMoney(worker.baseSalary).lte(0)) refuse(worker, "set a positive daily rate");
  return { frequency, hourly };
}

/** The day's approval, refused unless its evidence and the official register still agree with it. */
function currentApproval(worker: Worker, row: MachineAttendanceRow | undefined, date: string) {
  if (!row?.approval || row.changedAfterApproval || row.fingerprint !== row.approval.fingerprint) {
    refuse(worker, "approve or reconcile machine attendance for " + date + " before payroll");
  }
  const { approval } = row;
  if (approval.status === "Rest" || approval.status === "Holiday") {
    if (row.officialStatus !== null) refuse(worker, "manual attendance conflicts with off day on " + date);
  } else if (row.officialStatus !== approval.status || approval.officialAttendanceId === null) {
    refuse(worker, "official attendance changed on " + date);
  }
  return approval;
}

const isMinutes = (value: number | null): value is number =>
  value !== null && Number.isSafeInteger(value) && value >= 0;

function approvedMinutes(worker: Worker, calculation: MachineDayCalculation, date: string) {
  const { regularMinutes: regular, overtimeMinutes: overtime, complete } = calculation;
  if (!isMinutes(regular) || !isMinutes(overtime) || !complete) refuse(worker, "invalid approved hours on " + date);
  return { regular, overtime };
}

const paidUnits = (status: string) =>
  status === "Half Day" ? 0.5 : ["Present", "Late", "Leave"].includes(status) ? 1 : 0;

export function approvedMachineWorker(
  worker: Worker,
  rows: MachineAttendanceRow[],
  dates: readonly string[]
): ApprovedMachinePayroll {
  const { frequency, hourly } = machinePayBasis(worker);
  const eligibleRows = rows.filter((row) => row.kind === "worker" && row.personId === worker.id);
  const byDate = new Map(eligibleRows.map((row) => [row.date, row]));
  if (byDate.size !== eligibleRows.length) refuse(worker, "duplicate schedule dates");
  let regularMinutes = 0;
  let overtimeMinutes = 0;
  let dailyUnits = 0;
  const attendance: ApprovedMachinePayroll["attendance"] = [];
  const evidence: unknown[] = [];
  for (const date of dates) {
    const approval = currentApproval(worker, byDate.get(date), date);
    const { status } = approval;
    if (hourly && status === "Leave") refuse(worker, "hourly paid leave requires a separately agreed pay calculation");
    const { regular, overtime } = approvedMinutes(worker, approval.calculation, date);
    regularMinutes += regular;
    overtimeMinutes += overtime;
    dailyUnits += paidUnits(status);
    attendance.push({ attendanceDate: date, status });
    evidence.push([date, approval.fingerprint, approval.approvedAt, status, regular, overtime]);
  }
  if (overtimeMinutes > 0 && toMoney(worker.overtimeRate).lte(0))
    refuse(worker, "set a positive overtime rate or review overtime first");
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        worker.id,
        frequency,
        worker.salaryType,
        worker.baseSalary,
        worker.hourlyRate,
        worker.overtimeRate,
        worker.transportAllowance,
        evidence,
      ])
    )
    .digest("hex");
  return { hours: { regularMinutes, overtimeMinutes, dailyUnits, hourly }, attendance, fingerprint };
}

/** Before any lock is taken: the evidence the user previewed must still be current. */
export async function assertPreviewedMachineEvidence(
  db: DatabaseOrTransaction,
  companyId: number,
  workers: Worker[],
  period: { from: string; to: string },
  request: { useApprovedMachineHours?: boolean; machineEvidence?: Record<string, string> }
) {
  const previewed = request.machineEvidence;
  if (!request.useApprovedMachineHours) {
    if (previewed) throw new PayrollServiceError(400, "Machine payroll selection mismatch");
    return;
  }
  const current = await loadApprovedMachinePayroll(db, companyId, workers, period.from, period.to);
  if (
    !previewed ||
    Object.keys(previewed).length !== current.size ||
    [...current].some(([id, value]) => previewed[String(id)] !== value.fingerprint)
  ) {
    throw new PayrollServiceError(409, "Attendance or pay rates changed; preview again");
  }
}

/** Payroll notes keep the fingerprint of the evidence the pay was calculated from. */
export function machinePayrollNotes(notes: string | null | undefined, fingerprint: string | undefined): string {
  return [notes, "Approved machine attendance: " + fingerprint].filter(Boolean).join("\n");
}

export async function loadApprovedMachinePayroll(
  db: DatabaseOrTransaction,
  companyId: number,
  workers: Worker[],
  from: string,
  to: string
) {
  if (pcLocalMode()) throw new PayrollServiceError(409, "Machine payroll is cloud-only");
  if (!machineDate.safeParse(from).success || !machineDate.safeParse(to).success || !workers.length) {
    throw new PayrollServiceError(400, "Select workers and valid payroll dates");
  }
  let dates: string[];
  try {
    dates = enumerateDates(from, to);
  } catch {
    throw new PayrollServiceError(400, "Machine payroll requires a period of 1–31 days");
  }
  const report = await loadMachineAttendanceReport(db, companyId, from, to, {
    includePickers: false,
    workerIds: workers.map((worker) => worker.id),
  });
  const byWorker = new Map<number, MachineAttendanceRow[]>();
  for (const row of report.rows) {
    const list = byWorker.get(row.personId) ?? [];
    list.push(row);
    byWorker.set(row.personId, list);
  }
  return new Map(
    workers.map((worker) => [worker.id, approvedMachineWorker(worker, byWorker.get(worker.id) ?? [], dates)])
  );
}

/** Caller holds company payroll lock. Lock physical device ingestion, rates and official rows before the final review. */
export async function lockAndVerifyMachinePayroll(
  tx: DbTransaction,
  companyId: number,
  workerIds: number[],
  from: string,
  to: string,
  expected: Record<string, string> | undefined
) {
  if (!expected || !workerIds.length || Object.keys(expected).length !== workerIds.length) {
    throw new PayrollServiceError(409, "Preview approved machine payroll before generating");
  }
  await lockAttendanceDevicesForReview(tx, companyId);
  const workers = await tx
    .select()
    .from(factoryWorkers)
    .where(and(eq(factoryWorkers.companyId, companyId), inArray(factoryWorkers.id, workerIds)))
    .orderBy(factoryWorkers.id)
    .for("update");
  await tx
    .select({ id: factoryAttendance.id })
    .from(factoryAttendance)
    .where(
      and(
        eq(factoryAttendance.companyId, companyId),
        inArray(factoryAttendance.workerId, workerIds),
        gte(factoryAttendance.attendanceDate, from),
        lte(factoryAttendance.attendanceDate, to)
      )
    )
    .orderBy(factoryAttendance.id)
    .for("update");
  if (workers.length !== workerIds.length) throw new PayrollServiceError(409, "Worker selection changed");
  const reviewed = await loadApprovedMachinePayroll(tx, companyId, workers, from, to);
  for (const [id, value] of reviewed) {
    if (expected[String(id)] !== value.fingerprint)
      throw new PayrollServiceError(409, "Attendance or pay rates changed; preview again");
  }
  return { workers: new Map(workers.map((worker) => [worker.id, worker])), reviewed };
}
