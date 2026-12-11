/**
 * Recomputes every salary advance balance of a company from its manual
 * deductions and the advance deductions of PAID ERP payroll runs (FIFO per
 * employee). Extracted unchanged from the POST /api/salary-advances/reconcile
 * handler in ./salaryAdvanceRoutes.ts.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import type Decimal from "decimal.js";

import { db } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";
import {companyClosedThroughTx} from "../../services/accounting/voucherCorrection";
import {sourceRefuse} from "../../services/accounting/managementSourceRevisions";
import { erpPayrollRunItems, erpPayrollRuns, salaryAdvanceDeductions, salaryAdvances } from "@shared/schema";

/** An advance is paid off only when nothing is left at cents. */
export function isPaidOff(remaining: Decimal): boolean {
  return !remaining.toDecimalPlaces(2).greaterThan(0);
}

/** With a management lock, deduction rows are the same dated evidence used by
 * historical Net Position. The legacy FIFO pass must not count paid payroll
 * item totals again on top of those already-recorded deductions.
 */
async function reconcileLockedAdvanceCache(companyId:number):Promise<number|null>{
 return db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(74122,${companyId})`);
  if(!await companyClosedThroughTx(tx,companyId))return null;
  const advances=await tx.select().from(salaryAdvances).where(eq(salaryAdvances.companyId,companyId)).orderBy(salaryAdvances.id).for("update");
  if(!advances.length)return 0;
  const deductions=await tx.select().from(salaryAdvanceDeductions).where(inArray(salaryAdvanceDeductions.salaryAdvanceId,advances.map(a=>a.id))).orderBy(salaryAdvanceDeductions.id).for("update");
  const totals=new Map<number,Decimal>();
  for(const d of deductions)totals.set(d.salaryAdvanceId,(totals.get(d.salaryAdvanceId)??new MoneyDecimal(0)).plus(toMoney(d.deductionAmount)));
  // Detect obvious missing allocation evidence. Do not fabricate an advance
  // allocation from a paid run's monthly amount.
  const coverage=await tx.execute(sql`
    WITH paid AS (
      SELECT i.employee_id,left(r.date::text,7) AS month,SUM(i.deduction) AS amount
      FROM erp_payroll_runs r JOIN erp_payroll_run_items i ON i.run_id=r.id
      WHERE r.company_id=${companyId} AND r.status='PAID' AND i.deduction>0
      GROUP BY i.employee_id,left(r.date::text,7)
    ), recorded AS (
      SELECT a.employee_id,d.payroll_month AS month,SUM(d.deduction_amount) AS amount
      FROM salary_advances a JOIN salary_advance_deductions d ON d.salary_advance_id=a.id
      WHERE a.company_id=${companyId} GROUP BY a.employee_id,d.payroll_month
    )
    SELECT 1 FROM paid p LEFT JOIN recorded d ON d.employee_id=p.employee_id AND d.month=p.month
    WHERE COALESCE(d.amount,0)<p.amount LIMIT 1`);
  if(coverage.rows.length)sourceRefuse("Some historical payroll advance deductions have no matching recorded allocations. Review the original evidence before reconciling.");
  let fixed=0;
  for(const a of advances){
   const remaining=toMoney(a.amount).minus(totals.get(a.id)??0);
   if(remaining.lt(0)||remaining.gt(a.amount))sourceRefuse("Recorded advance deductions exceed the original advance or have an invalid balance.");
   if(!remaining.eq(a.remainingBalance)||a.fullyPaid!==isPaidOff(remaining)){
    await tx.update(salaryAdvances).set({remainingBalance:remaining.toFixed(2),fullyPaid:isPaidOff(remaining)}).where(and(eq(salaryAdvances.companyId,companyId),eq(salaryAdvances.id,a.id)));
    fixed++;
   }
  }
  return fixed;
 });
}

/** Returns how many advances were corrected. */
export async function reconcileSalaryAdvanceBalances(companyId: number): Promise<number> {
  const locked=await reconcileLockedAdvanceCache(companyId);
  if(locked!==null)return locked;
  const allAdvances = await db
    .select()
    .from(salaryAdvances)
    .where(eq(salaryAdvances.companyId, companyId))
    .orderBy(salaryAdvances.employeeId, salaryAdvances.advanceDate);
  const allManualDeductions = await db
    .select()
    .from(salaryAdvanceDeductions)
    .where(
      allAdvances.length
        ? inArray(
            salaryAdvanceDeductions.salaryAdvanceId,
            allAdvances.map((advance) => advance.id)
          )
        : sql`false`
    );
  const manualByAdvance = new Map<number, Decimal>();
  for (const deduction of allManualDeductions) {
    manualByAdvance.set(
      deduction.salaryAdvanceId,
      (manualByAdvance.get(deduction.salaryAdvanceId) ?? new MoneyDecimal(0)).plus(toMoney(deduction.deductionAmount))
    );
  }
  const paidRuns = await db
    .select({ id: erpPayrollRuns.id })
    .from(erpPayrollRuns)
    .where(and(eq(erpPayrollRuns.companyId, companyId), eq(erpPayrollRuns.status, "PAID")));
  const payrollByEmployee = new Map<number, Decimal>();
  if (paidRuns.length) {
    const items = await db
      .select({ employeeId: erpPayrollRunItems.employeeId, deduction: erpPayrollRunItems.deduction })
      .from(erpPayrollRunItems)
      .where(
        inArray(
          erpPayrollRunItems.runId,
          paidRuns.map((run) => run.id)
        )
      );
    for (const item of items) {
      const amount = toMoney(item.deduction);
      if (amount.greaterThan(0) && item.employeeId) {
        payrollByEmployee.set(
          item.employeeId,
          (payrollByEmployee.get(item.employeeId) ?? new MoneyDecimal(0)).plus(amount)
        );
      }
    }
  }
  const grouped = new Map<number, typeof allAdvances>();
  for (const advance of allAdvances)
    grouped.set(advance.employeeId, [...(grouped.get(advance.employeeId) || []), advance]);

  let fixed = 0;
  await db.transaction(async (tx) => {
    for (const [employeeId, advances] of grouped) {
      const balances = advances.map((advance) => ({
        id: advance.id,
        balance: MoneyDecimal.max(
          0,
          toMoney(advance.amount).minus(manualByAdvance.get(advance.id) ?? new MoneyDecimal(0))
        ),
      }));
      let payrollRemaining: Decimal = payrollByEmployee.get(employeeId) ?? new MoneyDecimal(0);
      for (const entry of balances) {
        if (!payrollRemaining.greaterThan(0)) break;
        const deduction = MoneyDecimal.min(entry.balance, payrollRemaining);
        entry.balance = entry.balance.minus(deduction);
        payrollRemaining = payrollRemaining.minus(deduction);
      }
      for (let index = 0; index < advances.length; index++) {
        const advance = advances[index];
        const newBalance = MoneyDecimal.max(0, balances[index].balance).toDecimalPlaces(2);
        const fullyPaid = isPaidOff(newBalance);
        // Any difference at cents is corrected (a 0.01 drift used to be left in place).
        if (
          !toMoney(advance.remainingBalance).toDecimalPlaces(2).equals(newBalance) ||
          advance.fullyPaid !== fullyPaid
        ) {
          await tx
            .update(salaryAdvances)
            .set({ remainingBalance: newBalance.toFixed(2), fullyPaid })
            .where(eq(salaryAdvances.id, advance.id));
          fixed++;
        }
      }
    }
  });
  return fixed;
}
