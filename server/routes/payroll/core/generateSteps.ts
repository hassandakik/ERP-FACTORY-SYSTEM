// Extracted from ./generate.ts
import type { Request, Response } from "express";
import { db } from "../../../db";
import { eq, and, gte, lte, inArray } from "drizzle-orm";
import type Decimal from "decimal.js";
import { MoneyDecimal, parseMoneyInput, toMoney } from "../../../lib/money";
import {
  factoryWorkers,
  factoryPayrolls,
  factoryWorkerAdvances,
  factoryWorkerDeductions,
  factoryAttendance,
} from "@shared/schema";
import { findOrCreateLedger, getFactoryCompanyId } from "./_helpers";
import { assertNoOverlappingPayroll } from "../../../services/payroll/payrollPeriodOverlapPolicy";

/** A factory worker row, as the bulk generation selects it. */
export type PayrollTargetWorker = typeof factoryWorkers.$inferSelect;

/** Request checks, the target workers and the pre-transaction overlap guard. */
export async function payrollGenerateStep1(req: Request, res: Response) {
  const companyId = getFactoryCompanyId(req);
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  const {
    workerIds,
    periodStart,
    periodEnd,
    daysCount,
    bonusPerWorker,
    cashAccountId,
    notes,
    advanceOverrides,
    transportOverrides,
  } = req.body;
  if (!periodStart || !periodEnd)
    return { done: true as const, value: res.status(400).json({ message: "Period dates required" }) };
  // advanceOverrides: { [workerId: string]: number } — user-approved deduction per worker

  const days = daysCount
    ? parseInt(daysCount)
    : Math.floor((new Date(periodEnd).getTime() - new Date(periodStart).getTime()) / (1000 * 60 * 60 * 24)) + 1;
  const parsedBonus = parseMoneyInput(bonusPerWorker || "0");
  if (!parsedBonus) return { done: true as const, value: res.status(400).json({ message: "Invalid amount" }) };
  // Every payroll component is taken at cents so the stored parts add up to the stored net.
  const bonus = parsedBonus.toDecimalPlaces(2);
  /** A per-worker override from the request, or null when absent or unparsable (the default applies). */
  const overrideFor = (overrides: Record<string, unknown> | undefined, workerId: number) => {
    const value = overrides?.[String(workerId)];
    if (value === undefined || value === null) return null;
    const parsed = parseMoneyInput(value);
    return parsed && parsed.gte(0) ? parsed : null;
  };

  let targetWorkers: PayrollTargetWorker[];
  if (workerIds && workerIds.length > 0) {
    targetWorkers = await db
      .select()
      .from(factoryWorkers)
      .where(and(eq(factoryWorkers.companyId, companyId), inArray(factoryWorkers.id, workerIds)));
  } else {
    targetWorkers = await db
      .select()
      .from(factoryWorkers)
      .where(and(eq(factoryWorkers.companyId, companyId), eq(factoryWorkers.active, true)));
  }

  // Refuse to create a second draft/accrual for days already covered by
  // another payroll. It is not safe to pay a full month again after an
  // overlapping partial period has already been paid.
  const workerIdList = targetWorkers.map((w) => w.id);
  if (workerIdList.length > 0) {
    const existing = await db
      .select({
        id: factoryPayrolls.id,
        workerId: factoryPayrolls.workerId,
        periodStart: factoryPayrolls.periodStart,
        periodEnd: factoryPayrolls.periodEnd,
        status: factoryPayrolls.status,
      })
      .from(factoryPayrolls)
      .where(
        and(
          eq(factoryPayrolls.companyId, companyId),
          inArray(factoryPayrolls.workerId, workerIdList),
          lte(factoryPayrolls.periodStart, periodEnd),
          gte(factoryPayrolls.periodEnd, periodStart)
        )
      );
    assertNoOverlappingPayroll(existing, workerIdList, periodStart, periodEnd);
  }

  return {
    done: false as const,
    companyId,
    periodStart,
    periodEnd,
    cashAccountId,
    notes,
    advanceOverrides,
    transportOverrides,
    days,
    bonus,
    overrideFor,
    targetWorkers,
    workerIdList,
  };
}

type PayrollGenerateRequest = Extract<Awaited<ReturnType<typeof payrollGenerateStep1>>, { done: false }>;

/** Attendance, outstanding advances, pending deductions and the per-worker ledger accounts. */
export async function payrollGenerateStep2({
  companyId,
  periodStart,
  periodEnd,
  targetWorkers,
  workerIdList,
}: Pick<PayrollGenerateRequest, "companyId" | "periodStart" | "periodEnd" | "targetWorkers" | "workerIdList">) {
  // Fetch all attendance records for the period (for monthly attendance-based calculation)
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

  const allOutstandingAdvances = await db
    .select()
    .from(factoryWorkerAdvances)
    .where(
      and(
        eq(factoryWorkerAdvances.companyId, companyId),
        eq(factoryWorkerAdvances.fullyPaid, false),
        eq(factoryWorkerAdvances.repaymentType, "salary_deduction")
      )
    );
  const advanceByWorker: Record<number, Decimal> = {};
  for (const adv of allOutstandingAdvances) {
    advanceByWorker[adv.workerId] = (advanceByWorker[adv.workerId] ?? new MoneyDecimal(0)).plus(
      toMoney(adv.remainingBalance)
    );
  }

  // Fetch pending (unapplied) deductions per worker
  const allPendingDeductions = await db
    .select()
    .from(factoryWorkerDeductions)
    .where(and(eq(factoryWorkerDeductions.companyId, companyId), eq(factoryWorkerDeductions.applied, false)));
  const deductionByWorker: Record<number, number[]> = {};
  for (const ded of allPendingDeductions) {
    if (!deductionByWorker[ded.workerId]) deductionByWorker[ded.workerId] = [];
    deductionByWorker[ded.workerId].push(ded.id);
  }
  const deductionAmtByWorker: Record<number, Decimal> = {};
  for (const ded of allPendingDeductions) {
    deductionAmtByWorker[ded.workerId] = (deductionAmtByWorker[ded.workerId] ?? new MoneyDecimal(0)).plus(
      toMoney(ded.amount)
    );
  }

  // Pre-resolve per-worker ledger accounts OUTSIDE the transaction
  // Sequential calls to avoid simultaneous MAX(code) reads returning the same nextCode
  const payableAccGen = await findOrCreateLedger(companyId, "Payroll Payable", "Liability");
  const advancesAccGen = await findOrCreateLedger(companyId, "Factory Worker Advances", "Asset");
  // Ensure group header accounts exist — worker accounts nest under them in the chart of accounts
  const salaryGroupAcc = await findOrCreateLedger(companyId, "Salary Expense - Workers", "Expense", {
    subType: "Group",
  });
  const bonusGroupAcc = await findOrCreateLedger(companyId, "Bonus Expense - Workers", "Expense", {
    subType: "Group",
  });
  // Map: workerId → { salaryId, bonusId } — each worker gets their own named expense account
  const workerAccCache = new Map<number, { salaryId: number; bonusId: number }>();
  for (const worker of targetWorkers) {
    const workerName = (worker.fullName as string) || `Worker #${worker.id}`;
    const sa = await findOrCreateLedger(companyId, `Salary Expense - ${workerName}`, "Expense", {
      parentId: salaryGroupAcc.id,
    });
    const ba = await findOrCreateLedger(companyId, `Bonus Expense - ${workerName}`, "Expense", {
      parentId: bonusGroupAcc.id,
    });
    workerAccCache.set(worker.id, { salaryId: sa.id, bonusId: ba.id });
  }

  return {
    attendanceByWorker,
    advanceByWorker,
    deductionByWorker,
    deductionAmtByWorker,
    payableAccGen,
    advancesAccGen,
    workerAccCache,
  };
}
