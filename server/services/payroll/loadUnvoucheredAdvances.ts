import { db } from "../../db";
import { factoryWorkerAdvances, factoryWorkers, vouchers } from "@shared/schema";
import { eq, desc, and, sql } from "drizzle-orm";

export async function loadUnvoucheredAdvances(companyId: number) {
  const allAdvances = await db
    .select({
      id: factoryWorkerAdvances.id,
      workerId: factoryWorkerAdvances.workerId,
      advanceDate: factoryWorkerAdvances.advanceDate,
      amount: factoryWorkerAdvances.amount,
      remainingBalance: factoryWorkerAdvances.remainingBalance,
      cashAccountId: factoryWorkerAdvances.cashAccountId,
      notes: factoryWorkerAdvances.notes,
      repaymentType: factoryWorkerAdvances.repaymentType,
      workerName: factoryWorkers.fullName,
    })
    .from(factoryWorkerAdvances)
    .innerJoin(factoryWorkers, eq(factoryWorkerAdvances.workerId, factoryWorkers.id))
    .where(eq(factoryWorkerAdvances.companyId, companyId))
    .orderBy(desc(factoryWorkerAdvances.advanceDate));

  const existingVoucherAdvanceIds = await db
    .select({ voucherNumber: vouchers.voucherNumber })
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), sql`${vouchers.voucherNumber} LIKE 'PAYMENT-ADV-%'`));

  const voucheredIds = new Set<number>();
  for (const v of existingVoucherAdvanceIds) {
    const match = v.voucherNumber.match(/^PAYMENT-ADV-(\d+)-/);
    if (match) voucheredIds.add(parseInt(match[1]));
  }

  const unvouchered = allAdvances.filter((a) => !voucheredIds.has(a.id) || a.cashAccountId === null);
  return unvouchered;
}
