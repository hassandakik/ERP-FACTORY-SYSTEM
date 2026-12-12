/**
 * Factory payroll bulk generation (POST /api/factory/payrolls/generate-bulk).
 *
 * Replaces the payrollGenerateStep1 → payrollGenerateStep2 → transaction step
 * chain: typed request in, created count out; refusals are thrown as
 * `PayrollServiceError` or `PayrollPeriodOverlapError`.
 */
import type Decimal from "decimal.js";
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { factoryAttendance, factoryPayrolls, factoryWorkerDeductions, factoryWorkers } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal, parseMoneyInput, toMoney } from "../../lib/money";
import {
  findOrCreateLedger,
  lockPayrollAdvances,
  settleAdvancesForPayroll,
  writeDaybookEntry,
} from "../../routes/payroll/core/_helpers";
import { computeWorkerPayAmounts } from "../../routes/payroll/core/workerPayAmounts";
import { allocatePayrollAccountingAmounts, moneyFromCents } from "../accounting/payrollAccountingAmounts";
import {
  postPayrollGenerationJournalTx,
  type PayrollWorkerExpense,
  type SessionActorSource,
} from "./payrollGenerationJournal";
import { assertNoOverlappingPayroll } from "./payrollPeriodOverlapPolicy";
import { PayrollServiceError } from "./payrollServiceError";
import { loadApprovedMachinePayroll, lockAndVerifyMachinePayroll } from "./approvedMachinePayroll";

/** A factory worker row, as the bulk generation selects it. */
export type PayrollTargetWorker = typeof factoryWorkers.$inferSelect;
type NumberLike = number | string;
type PerWorkerOverrides = Record<string, NumberLike | null> | null | undefined;

/** The request body (see payrollGenerateBulkInput). */
export interface BulkPayrollRequest {
  workerIds?: NumberLike[] | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  daysCount?: NumberLike | null;
  bonusPerWorker?: NumberLike | null;
  cashAccountId?: NumberLike | null;
  notes?: string | null;
  advanceOverrides?: PerWorkerOverrides;
  transportOverrides?: PerWorkerOverrides;
  useApprovedMachineHours?: boolean;
  machineEvidence?: Record<string, string>;
}

/** A per-worker override from the request, or null when absent or unparsable (the default applies). */
function overrideFor(overrides: PerWorkerOverrides, workerId: number) {
  const value = overrides?.[String(workerId)];
  if (value === undefined || value === null) return null;
  const parsed = parseMoneyInput(value);
  return parsed && parsed.gte(0) ? parsed : null;
}

/** Period, day count and per-worker bonus, or a 400 refusal. */
function parsePeriod(request: BulkPayrollRequest) {
  const { periodStart, periodEnd, daysCount, bonusPerWorker } = request;
  if (!periodStart || !periodEnd) throw new PayrollServiceError(400, "Period dates required");
  const days = daysCount
    ? parseInt(String(daysCount))
    : Math.floor((new Date(periodEnd).getTime() - new Date(periodStart).getTime()) / (1000 * 60 * 60 * 24)) + 1;
  const parsedBonus = parseMoneyInput(bonusPerWorker || "0");
  if (!parsedBonus) throw new PayrollServiceError(400, "Invalid amount");
  // Every payroll component is taken at cents so the stored parts add up to the stored net.
  return { periodStart, periodEnd, days, bonus: parsedBonus.toDecimalPlaces(2) };
}

const overlapColumns = {
  id: factoryPayrolls.id,
  workerId: factoryPayrolls.workerId,
  periodStart: factoryPayrolls.periodStart,
  periodEnd: factoryPayrolls.periodEnd,
  status: factoryPayrolls.status,
};

/** Payrolls of these workers whose period overlaps [periodStart, periodEnd]. */
function overlapWhere(companyId: number, workerIdList: number[], periodStart: string, periodEnd: string) {
  return and(
    eq(factoryPayrolls.companyId, companyId),
    inArray(factoryPayrolls.workerId, workerIdList),
    lte(factoryPayrolls.periodStart, periodEnd),
    gte(factoryPayrolls.periodEnd, periodStart)
  );
}

/** The requested workers (or every active worker), refusing periods another payroll already covers. */
async function loadTargetWorkers(
  companyId: number,
  workerIds: NumberLike[] | null | undefined,
  periodStart: string,
  periodEnd: string
) {
  const targetWorkers: PayrollTargetWorker[] =
    workerIds && workerIds.length > 0
      ? await db
          .select()
          .from(factoryWorkers)
          .where(and(eq(factoryWorkers.companyId, companyId), inArray(factoryWorkers.id, workerIds as number[])))
      : await db
          .select()
          .from(factoryWorkers)
          .where(and(eq(factoryWorkers.companyId, companyId), eq(factoryWorkers.active, true)));

  // Refuse to create a second draft/accrual for days already covered by
  // another payroll. It is not safe to pay a full month again after an
  // overlapping partial period has already been paid.
  const workerIdList = targetWorkers.map((w) => w.id);
  if (workerIdList.length > 0) {
    const existing = await db
      .select(overlapColumns)
      .from(factoryPayrolls)
      .where(overlapWhere(companyId, workerIdList, periodStart, periodEnd));
    assertNoOverlappingPayroll(existing, workerIdList, periodStart, periodEnd);
  }
  return { targetWorkers, workerIdList };
}

type AttendanceRow = typeof factoryAttendance.$inferSelect;

/** Attendance and pending (unapplied) deductions per worker. */
async function loadWorkerInputs(companyId: number, periodStart: string, periodEnd: string, workerIdList: number[]) {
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
    (deductionByWorker[ded.workerId] ??= []).push(ded.id);
    deductionAmtByWorker[ded.workerId] = (deductionAmtByWorker[ded.workerId] ?? new MoneyDecimal(0)).plus(
      toMoney(ded.amount)
    );
  }
  return { attendanceByWorker, deductionByWorker, deductionAmtByWorker };
}

/**
 * Per-worker ledger accounts, resolved OUTSIDE the transaction and one at a
 * time so simultaneous MAX(code) reads cannot return the same next code.
 */
async function resolvePayrollLedgers(companyId: number, targetWorkers: PayrollTargetWorker[]) {
  const payableAccGen = await findOrCreateLedger(companyId, "Payroll Payable", "Liability");
  const advancesAccGen = await findOrCreateLedger(companyId, "Factory Worker Advances", "Asset");
  // Group header accounts: worker accounts nest under them in the chart of accounts.
  const salaryGroupAcc = await findOrCreateLedger(companyId, "Salary Expense - Workers", "Expense", {
    subType: "Group",
  });
  const bonusGroupAcc = await findOrCreateLedger(companyId, "Bonus Expense - Workers", "Expense", {
    subType: "Group",
  });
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
  return { payableAccGen, advancesAccGen, workerAccCache };
}

/**
 * Take the company-wide payroll advisory lock and re-check overlaps under it, so
 * a concurrent overlapping run is refused before any advance or ledger write.
 */
async function lockPayrollPeriodTx(
  tx: DbTransaction,
  companyId: number,
  workerIdList: number[],
  periodStart: string,
  periodEnd: string
) {
  // Guard a concurrent overlapping run while the company-wide advisory
  // lock is held; no advances or ledger entries have been written yet.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`factory-payroll-company:${companyId}`})::bigint)`);
  if (workerIdList.length > 0) {
    const lockedExisting = await tx
      .select(overlapColumns)
      .from(factoryPayrolls)
      .where(overlapWhere(companyId, workerIdList, periodStart, periodEnd))
      .for("update");
    assertNoOverlappingPayroll(lockedExisting, workerIdList, periodStart, periodEnd);
  }
}

export interface GenerateBulkFactoryPayrollsInput {
  companyId: number;
  request: BulkPayrollRequest;
  /** Whose session posts the generation journal. */
  actorSource: SessionActorSource;
}

/** Create DRAFT payrolls for the workers, settle advances and post the accrual; returns how many were created. */
export async function generateBulkFactoryPayrolls(input: GenerateBulkFactoryPayrollsInput): Promise<number> {
  const { companyId, request } = input;
  const { periodStart, periodEnd, days, bonus } = parsePeriod(request);
  const { targetWorkers, workerIdList } = await loadTargetWorkers(companyId, request.workerIds, periodStart, periodEnd);
  if (request.useApprovedMachineHours) {
    const initial = await loadApprovedMachinePayroll(db, companyId, targetWorkers, periodStart, periodEnd);
    if (
      !request.machineEvidence ||
      Object.keys(request.machineEvidence).length !== initial.size ||
      [...initial].some(([id, value]) => request.machineEvidence?.[String(id)] !== value.fingerprint)
    ) {
      throw new PayrollServiceError(409, "Attendance or pay rates changed; preview again");
    }
  } else if (request.machineEvidence) {
    throw new PayrollServiceError(400, "Machine payroll selection mismatch");
  }
  const { attendanceByWorker, deductionByWorker, deductionAmtByWorker } = await loadWorkerInputs(
    companyId,
    periodStart,
    periodEnd,
    workerIdList
  );
  const { payableAccGen, advancesAccGen, workerAccCache } = await resolvePayrollLedgers(companyId, targetWorkers);

  return db.transaction(async (tx) => {
    await lockPayrollPeriodTx(tx, companyId, workerIdList, periodStart, periodEnd);
    const machine = request.useApprovedMachineHours
      ? await lockAndVerifyMachinePayroll(tx, companyId, workerIdList, periodStart, periodEnd, request.machineEvidence)
      : null;
    const advancesByWorker = await lockPayrollAdvances(tx, companyId, workerIdList);
    let count = 0;
    let totalNetCents = 0;
    let totalAdvanceDeductionsCents = 0;
    // Track the exact persisted two-decimal worker values used by accounting.
    const workerExpenses: PayrollWorkerExpense[] = [];
    for (const worker of targetWorkers) {
      const advances = advancesByWorker.get(worker.id) ?? [];
      const {
        base,
        transport,
        advanceDeduction,
        pendingDeductions: workerPendingDeductions,
        net,
        overtimePay,
        overtimeHours,
      } = computeWorkerPayAmounts({
        worker: machine?.workers.get(worker.id) ?? worker,
        machineHours: machine?.reviewed.get(worker.id)?.hours,
        days,
        periodStart,
        periodEnd,
        attendance: machine?.reviewed.get(worker.id)?.attendance ?? (attendanceByWorker.get(worker.id) || []),
        bonus,
        transportOverride: overrideFor(request.transportOverrides, worker.id),
        advanceBalance: advances.reduce((sum, advance) => sum.plus(advance.remainingBalance), new MoneyDecimal(0)),
        advanceOverride: overrideFor(request.advanceOverrides, worker.id),
        pendingDeductions: deductionAmtByWorker[worker.id] ?? new MoneyDecimal(0),
      });
      const accounting = allocatePayrollAccountingAmounts({
        netSalary: net.toFixed(2),
        advances: advanceDeduction.toFixed(2),
        bonus: bonus.toFixed(2),
      });
      const workerName = (worker.fullName as string) || `Worker #${worker.id}`;
      workerExpenses.push({
        workerId: worker.id,
        workerName,
        salAmt: accounting.salaryExpense,
        bonAmt: accounting.bonusExpense,
      });
      const [newPayroll] = await tx
        .insert(factoryPayrolls)
        .values({
          companyId,
          workerId: worker.id,
          periodStart,
          periodEnd,
          baseSalary: base.toFixed(2),
          bonuses: bonus.toFixed(2),
          transport: transport.toFixed(2),
          baleEarnings: "0",
          kgEarnings: "0",
          overtimePay: overtimePay?.toFixed(2) ?? "0",
          deductions: workerPendingDeductions.toFixed(2),
          advances: accounting.advances,
          netSalary: accounting.netSalary,
          balesCount: 0,
          kgProcessed: "0",
          overtimeHours: overtimeHours?.toFixed(2) ?? "0",
          status: "DRAFT",
          notes: machine
            ? [request.notes, "Approved machine attendance: " + machine.reviewed.get(worker.id)?.fingerprint]
                .filter(Boolean)
                .join("\n")
            : request.notes || null,
          cashAccountId: request.cashAccountId ? parseInt(String(request.cashAccountId)) : null,
        })
        .returning({ id: factoryPayrolls.id });
      // Mark pending deductions as applied
      if (deductionByWorker[worker.id]?.length) {
        await tx
          .update(factoryWorkerDeductions)
          .set({ applied: true, payrollId: newPayroll.id })
          .where(inArray(factoryWorkerDeductions.id, deductionByWorker[worker.id]));
      }
      // Settle the same cent-exact advance amount persisted on the payroll.
      await settleAdvancesForPayroll(tx, advances, accounting.advances);
      totalNetCents += accounting.netCents;
      totalAdvanceDeductionsCents += accounting.advanceCents;
      count++;
    }
    await postPayrollGenerationJournalTx(tx, input.actorSource, {
      companyId,
      periodStart,
      periodEnd,
      count,
      totalNetCents,
      totalAdvanceDeductionsCents,
      workerExpenses,
      workerAccCache,
      payableAccGen,
      advancesAccGen,
    });
    const totalNet = toMoney(moneyFromCents(totalNetCents)).toNumber();
    await writeDaybookEntry(tx, {
      companyId,
      txDate: periodStart,
      txType: "PAYROLL_GENERATED",
      description: `Payroll generated: ${count} worker${count !== 1 ? "s" : ""} for period ${periodStart} – ${periodEnd}`,
      amountCurrency: totalNet,
      amountUsd: totalNet,
    });
    return count;
  });
}
