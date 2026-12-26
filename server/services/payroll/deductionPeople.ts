import { and, eq, isNotNull } from "drizzle-orm";
import { employees, factoryWorkerDeductions, factoryWorkers } from "@shared/schema";
import { db } from "../../db";

/** ERP payroll sees the company's employees and Factory payroll its workers: neither list holds the other's rows. */
export const erpDeductionsOf = (companyId: number) =>
  and(eq(factoryWorkerDeductions.companyId, companyId), isNotNull(factoryWorkerDeductions.employeeId));
export const factoryDeductionsOf = (companyId: number) =>
  and(eq(factoryWorkerDeductions.companyId, companyId), isNotNull(factoryWorkerDeductions.workerId));

interface NewDeduction {
  companyId: number;
  amount: string;
  reason: string | null;
  deductionDate: string;
}

/** Records a deduction for an employee of the company; undefined when the company has no such employee. */
export async function createErpDeduction(employeeId: number, deduction: NewDeduction) {
  const ofCompany = and(eq(employees.id, employeeId), eq(employees.companyId, deduction.companyId));
  if ((await db.$count(employees, ofCompany)) === 0) return undefined;
  const [saved] = await db
    .insert(factoryWorkerDeductions)
    .values({ ...deduction, employeeId, applied: false })
    .returning();
  return { ...saved, workerId: employeeId };
}

/** Records a deduction for a Factory worker of the company; undefined when the company has no such worker. */
export async function createFactoryDeduction(workerId: number, deduction: NewDeduction) {
  const ofCompany = and(eq(factoryWorkers.id, workerId), eq(factoryWorkers.companyId, deduction.companyId));
  if ((await db.$count(factoryWorkers, ofCompany)) === 0) return undefined;
  const [saved] = await db
    .insert(factoryWorkerDeductions)
    .values({ ...deduction, workerId, applied: false })
    .returning();
  return saved;
}
