// Extracted from ./factoryPayrollBulkGeneration.ts
import type Decimal from "decimal.js";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { factoryAttendance, factoryWorkerDeductions } from "@shared/schema";
import { db } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";

type AttendanceRow = typeof factoryAttendance.$inferSelect;

/** Attendance and pending (unapplied) deductions per worker. */
export async function loadWorkerInputs(
  companyId: number,
  periodStart: string,
  periodEnd: string,
  workerIdList: number[]
) {
  const attendanceRecords = workerIdList.length
    ? await db
        .select()
        .from(factoryAttendance)
        .where(
          and(
            eq(factoryAttendance.companyId, companyId),
            gte(factoryAttendance.attendanceDate, periodStart),
            lte(factoryAttendance.attendanceDate, periodEnd),
            inArray(factoryAttendance.workerId, workerIdList)
          )
        )
    : [];
  const attendanceByWorker = new Map<number, AttendanceRow[]>();
  for (const att of attendanceRecords) {
    const list = attendanceByWorker.get(att.workerId) || [];
    list.push(att);
    attendanceByWorker.set(att.workerId, list);
  }

  const allPendingDeductions = await db
    .select()
    .from(factoryWorkerDeductions)
    .where(and(eq(factoryWorkerDeductions.companyId, companyId), eq(factoryWorkerDeductions.applied, false)));
  const deductionByWorker: Record<number, number[]> = {};
  const deductionAmtByWorker: Record<number, Decimal> = {};
  for (const ded of allPendingDeductions) {
    if (ded.workerId === null) continue;
    (deductionByWorker[ded.workerId] ??= []).push(ded.id);
    deductionAmtByWorker[ded.workerId] = (deductionAmtByWorker[ded.workerId] ?? new MoneyDecimal(0)).plus(
      toMoney(ded.amount)
    );
  }
  return { attendanceByWorker, deductionByWorker, deductionAmtByWorker };
}
