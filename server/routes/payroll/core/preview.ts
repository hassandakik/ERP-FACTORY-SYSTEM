/**
 * payrollCoreRoutes: PayrollPreview endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { payrollPreviewInput } from "./payrollCoreSchemas";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { eq, and, gte, lte, inArray } from "drizzle-orm";
import { factoryWorkers, factoryWorkerAdvances, factoryWorkerDeductions, factoryAttendance } from "@shared/schema";
import type Decimal from "decimal.js";
import { MoneyDecimal, parseMoneyInput, toMoney } from "../../../lib/money";
import { getFactoryCompanyId } from "./_helpers";
import { computeWorkerPayAmounts, daysInMonthOf } from "./workerPayAmounts";
import { summarizePayrollPreview } from "./summarizePayrollPreview";
import { registerPayrollPreviewExcelRoutes } from "./registerPayrollPreviewExcelRoutes";
import { loadApprovedMachinePayroll } from "../../../services/payroll/approvedMachinePayroll";
import { PayrollServiceError } from "../../../services/payroll/payrollServiceError";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

function transportOverrideReader(overrides?: Record<string, unknown>) {
  return (workerId: number) => {
    const value = overrides?.[String(workerId)];
    if (value === undefined || value === null) return null;
    const parsed = parseMoneyInput(value);
    return parsed && parsed.gte(0) ? parsed : null;
  };
}

function selectedWorkers(column: AnyPgColumn, ids?: number[]) {
  return ids?.length ? inArray(column, ids) : undefined;
}

function loadPendingAdjustments(companyId: number, workerIds?: number[]) {
  return Promise.all([
    db
      .select()
      .from(factoryWorkerAdvances)
      .where(
        and(
          eq(factoryWorkerAdvances.companyId, companyId),
          eq(factoryWorkerAdvances.fullyPaid, false),
          selectedWorkers(factoryWorkerAdvances.workerId, workerIds)
        )
      )
      .orderBy(factoryWorkerAdvances.advanceDate),
    db
      .select()
      .from(factoryWorkerDeductions)
      .where(
        and(
          eq(factoryWorkerDeductions.companyId, companyId),
          eq(factoryWorkerDeductions.applied, false),
          selectedWorkers(factoryWorkerDeductions.workerId, workerIds)
        )
      ),
  ]);
}

type AttendanceDay = { date: string; status: string };

/** Present, absent and half days of the period, each in date order. */
function attendanceBreakdown(records: readonly { attendanceDate: string; status: string }[]) {
  let presentDays = 0;
  let absentDays = 0;
  const presentDates: AttendanceDay[] = [];
  const absentDates: AttendanceDay[] = [];
  const halfDayDates: AttendanceDay[] = [];
  for (const { attendanceDate: date, status } of records) {
    if (status === "Present" || status === "Late" || status === "Leave") {
      presentDays += 1;
      presentDates.push({ date, status });
    } else if (status === "Half Day") {
      presentDays += 0.5;
      absentDays += 0.5;
      halfDayDates.push({ date, status });
    } else if (status === "Absent") {
      absentDays += 1;
      absentDates.push({ date, status });
    }
  }
  for (const dates of [presentDates, absentDates, halfDayDates]) dates.sort((a, b) => a.date.localeCompare(b.date));
  return { presentDays, absentDays, presentDates, absentDates, halfDayDates };
}

export function registerPayrollPreviewRoutes(app: Express) {
  // POST /api/factory/payrolls/preview - Preview payroll calculation with attendance breakdown (no DB writes)
  app.post(
    "/api/factory/payrolls/preview",
    requireAuth,
    validateRequest(payrollPreviewInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const {
          workerIds,
          periodStart,
          periodEnd,
          daysCount,
          bonusPerWorker,
          transportOverrides,
          useApprovedMachineHours,
        } = req.body;
        if (!periodStart || !periodEnd) return res.status(400).json({ message: "Period dates required" });

        const days = daysCount
          ? parseInt(daysCount)
          : Math.floor((new Date(periodEnd).getTime() - new Date(periodStart).getTime()) / (1000 * 60 * 60 * 24)) + 1;
        const parsedBonus = parseMoneyInput(bonusPerWorker || "0");
        if (!parsedBonus) return res.status(400).json({ message: "Invalid amount" });
        // Same cents as generate-bulk, so the preview shows what will be stored.
        const bonus = parsedBonus.toDecimalPlaces(2);
        const transportOverrideFor = transportOverrideReader(transportOverrides);

        if (req.query?.summary === "1") {
          if (useApprovedMachineHours) return res.status(400).json({ message: "Use detailed machine payroll preview" });
          return res.json(
            await summarizePayrollPreview({
              companyId,
              workerIds,
              periodStart,
              periodEnd,
              days,
              bonus,
              transportOverrideFor,
            })
          );
        }

        const workerFilter = selectedWorkers(factoryWorkers.id, workerIds) ?? eq(factoryWorkers.active, true);
        const targetWorkers = await db
          .select()
          .from(factoryWorkers)
          .where(and(eq(factoryWorkers.companyId, companyId), workerFilter));

        const approvedMachine = useApprovedMachineHours
          ? await loadApprovedMachinePayroll(db, companyId, targetWorkers, periodStart, periodEnd)
          : null;

        // Fetch all attendance records for the period in one query
        const workerIdList = targetWorkers.map((w) => w.id);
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

        const attendanceByWorker = new Map();
        for (const att of attendanceRecords) {
          const list = attendanceByWorker.get(att.workerId) || [];
          list.push(att);
          attendanceByWorker.set(att.workerId, list);
        }
        const [allAdvances, allPendingDeductions] = await loadPendingAdjustments(companyId, workerIds);
        // Separate salary-deduction advances (auto-deducted from pay) from loans (informational only)
        const advanceByWorker: Record<number, Decimal> = {};
        const advanceListByWorker: Record<number, typeof allAdvances> = {};
        const loanListByWorker: Record<number, typeof allAdvances> = {};
        const loanBalByWorker: Record<number, Decimal> = {};
        const processAllAdvances = () => {
          for (const adv of allAdvances) {
            if (adv.repaymentType === "salary_deduction") {
              advanceByWorker[adv.workerId] = (advanceByWorker[adv.workerId] ?? new MoneyDecimal(0)).plus(
                toMoney(adv.remainingBalance)
              );
              if (!advanceListByWorker[adv.workerId]) advanceListByWorker[adv.workerId] = [];
              advanceListByWorker[adv.workerId].push(adv);
            } else {
              loanBalByWorker[adv.workerId] = (loanBalByWorker[adv.workerId] ?? new MoneyDecimal(0)).plus(
                toMoney(adv.remainingBalance)
              );
              if (!loanListByWorker[adv.workerId]) loanListByWorker[adv.workerId] = [];
              loanListByWorker[adv.workerId].push(adv);
            }
          }
        };
        processAllAdvances();

        // Pending one-time salary deductions (factoryWorkerDeductions table)
        const pendingDeductionByWorker: Record<number, Decimal> = {};
        const pendingDeductionRecordsByWorker: Record<
          number,
          { id: number; amount: string; reason: string | null; deductionDate: string }[]
        > = {};
        for (const ded of allPendingDeductions) {
          accumulatePendingDeduction(pendingDeductionByWorker, ded, pendingDeductionRecordsByWorker);
        }

        // Transport denominator = total days in the MONTH of periodStart.
        // This ensures two half-month runs (e.g. Apr 1-15 + Apr 16-30) add up to
        // exactly the full monthly transport allowance for a fully-present worker.
        // e.g. for April (30 days): daily rate = $80/30 = $2.67 → 15d = $40
        const transportMonthDays = daysInMonthOf(periodStart);

        const result = targetWorkers.map((worker) => {
          // Attendance breakdown shown next to the amounts
          const machine = approvedMachine?.get(worker.id);
          const workerAttRecs = machine?.attendance ?? (attendanceByWorker.get(worker.id) || []);
          const { presentDays, absentDays, presentDates, absentDates, halfDayDates } =
            attendanceBreakdown(workerAttRecs);
          const totalAdvanceBalance = advanceByWorker[worker.id] ?? new MoneyDecimal(0);
          const pendingDeductionRecords = pendingDeductionRecordsByWorker[worker.id] || [];
          const pay = computeWorkerPayAmounts({
            worker,
            machineHours: machine?.hours,
            days,
            periodStart,
            periodEnd,
            attendance: workerAttRecs,
            bonus,
            transportOverride: transportOverrideFor(worker.id),
            advanceBalance: totalAdvanceBalance,
            advanceOverride: null,
            pendingDeductions: pendingDeductionByWorker[worker.id] ?? new MoneyDecimal(0),
          });
          const pendingAdvances = (advanceListByWorker[worker.id] || []).map((a) => ({
            id: a.id,
            advanceDate: a.advanceDate,
            amount: a.amount,
            remainingBalance: a.remainingBalance,
            notes: a.notes,
            repaymentType: a.repaymentType,
          }));
          const outstandingLoans = (loanListByWorker[worker.id] || []).map((a) => ({
            id: a.id,
            advanceDate: a.advanceDate,
            amount: a.amount,
            remainingBalance: a.remainingBalance,
            notes: a.notes,
            repaymentType: a.repaymentType,
          }));
          const totalLoanBalance = loanBalByWorker[worker.id] ?? new MoneyDecimal(0);

          return {
            id: worker.id,
            employeeCode: worker.employeeCode || null,
            name: worker.fullName,
            position: worker.position || null,
            base: pay.base.toNumber(),
            ...(machine
              ? {
                  machineAttendanceFingerprint: machine.fingerprint,
                  machineRegularMinutes: machine.hours.regularMinutes,
                  machineOvertimeMinutes: machine.hours.overtimeMinutes,
                  overtimePay: pay.overtimePay?.toNumber() ?? 0,
                }
              : {}),
            bonus: bonus.toNumber(),
            transport: pay.transport.toNumber(),
            transportMonthly: pay.transportMonthly.toNumber(),
            advanceDeduction: pay.advanceDeduction.toNumber(),
            totalAdvanceBalance: totalAdvanceBalance.toNumber(),
            pendingAdvances,
            pendingDeductions: pay.pendingDeductions.toNumber(),
            pendingDeductionRecords,
            outstandingLoans,
            totalLoanBalance: totalLoanBalance.toNumber(),
            net: pay.net.toNumber(),
            totalWorkingDays: transportMonthDays, // full month days — denominator used for proration
            presentDays,
            absentDays,
            presentDates,
            absentDates,
            halfDayDates,
          };
        });

        res.json(result);
      } catch (error: unknown) {
        if (error instanceof PayrollServiceError) return res.status(error.statusCode).json({ message: error.message });
        sendHttpError(res, error);
      }
    }
  );
  registerPayrollPreviewExcelRoutes(app);
}

function accumulatePendingDeduction(
  pendingDeductionByWorker: Record<number, Decimal>,
  ded: { workerId: number | null; amount: string; id: number; reason: string | null; deductionDate: string },
  pendingDeductionRecordsByWorker: Record<
    number,
    { id: number; amount: string; reason: string | null; deductionDate: string }[]
  >
) {
  if (ded.workerId === null) return;
  pendingDeductionByWorker[ded.workerId] = (pendingDeductionByWorker[ded.workerId] ?? new MoneyDecimal(0)).plus(
    toMoney(ded.amount)
  );
  if (!pendingDeductionRecordsByWorker[ded.workerId]) pendingDeductionRecordsByWorker[ded.workerId] = [];
  pendingDeductionRecordsByWorker[ded.workerId].push({
    id: ded.id,
    amount: ded.amount,
    reason: ded.reason,
    deductionDate: ded.deductionDate,
  });
}
