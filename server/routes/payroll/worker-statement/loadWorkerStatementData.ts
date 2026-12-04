// Extracted from ./statement.ts
import type { Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { db } from "../../../db";
import { eq, and, isNull, like, sql } from "drizzle-orm";
import {
  factoryWorkers,
  factoryPayrolls,
  factoryWorkerAdvances,
  factoryAdvanceRepayments,
  vouchers,
} from "@shared/schema";
import { getFactoryCompanyId } from "./_helpers";

/** Cash receipts only. Payroll deductions are represented by the payroll itself. */
export function loadWorkerAdvanceReceipts(companyId: number, workerId: number, startDate?: string, endDate?: string) {
  const conditions = [
    eq(factoryAdvanceRepayments.companyId, companyId),
    eq(factoryAdvanceRepayments.workerId, workerId),
    isNull(factoryAdvanceRepayments.payrollId),
    isNull(vouchers.deletedAt),
    eq(vouchers.voucherType, "Receipt"),
    like(vouchers.voucherNumber, "RECEIPT-REPAY-%"),
  ];
  if (startDate) conditions.push(sql`${factoryAdvanceRepayments.repaymentDate} >= ${startDate}`);
  if (endDate) conditions.push(sql`${factoryAdvanceRepayments.repaymentDate} <= ${endDate}`);
  return db
    .select({
      id: factoryAdvanceRepayments.id,
      advanceId: factoryAdvanceRepayments.advanceId,
      amount: factoryAdvanceRepayments.amount,
      date: factoryAdvanceRepayments.repaymentDate,
      voucherId: vouchers.id,
      voucherNumber: vouchers.voucherNumber,
      description: vouchers.description,
    })
    .from(factoryAdvanceRepayments)
    .innerJoin(
      vouchers,
      and(
        eq(vouchers.companyId, factoryAdvanceRepayments.companyId),
        sql`split_part(${vouchers.voucherNumber}, '-', 3) = ${factoryAdvanceRepayments.id}::text`
      )
    )
    .where(and(...conditions))
    .orderBy(factoryAdvanceRepayments.repaymentDate, factoryAdvanceRepayments.id);
}

export async function loadWorkerStatementData(req: Request, res: Response) {
  const workerId = parseId(req.params.id);
  if (workerId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  if (isNaN(workerId)) return { done: true as const, value: res.status(400).json({ message: "Invalid worker ID" }) };
  const companyId = getFactoryCompanyId(req);
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  const { startDate, endDate } = req.query as { startDate?: string; endDate?: string };

  // Worker info
  const [worker] = await db
    .select()
    .from(factoryWorkers)
    .where(and(eq(factoryWorkers.id, workerId), eq(factoryWorkers.companyId, companyId)));
  if (!worker) return { done: true as const, value: res.status(404).json({ message: "Worker not found" }) };
  const workerName = worker.fullName || `Worker #${workerId}`;

  // Advances
  const advConds = [eq(factoryWorkerAdvances.workerId, workerId), eq(factoryWorkerAdvances.companyId, companyId)];
  if (startDate) advConds.push(sql`${factoryWorkerAdvances.advanceDate} >= ${startDate}`);
  if (endDate) advConds.push(sql`${factoryWorkerAdvances.advanceDate} <= ${endDate}`);
  const advances = await db
    .select()
    .from(factoryWorkerAdvances)
    .where(and(...advConds))
    .orderBy(factoryWorkerAdvances.advanceDate);

  // Payrolls
  const payConds = [
    eq(factoryPayrolls.workerId, workerId),
    eq(factoryPayrolls.companyId, companyId),
    eq(factoryPayrolls.status, "PAID"),
  ];
  if (startDate) payConds.push(sql`${factoryPayrolls.paidAt}::date >= ${startDate}`);
  if (endDate) payConds.push(sql`${factoryPayrolls.paidAt}::date <= ${endDate}`);
  const payrolls = await db
    .select()
    .from(factoryPayrolls)
    .where(and(...payConds))
    .orderBy(factoryPayrolls.paidAt);
  const receipts = await loadWorkerAdvanceReceipts(companyId, workerId, startDate, endDate);
  return { done: false as const, companyId, startDate, endDate, workerName, advances, payrolls, receipts };
}
