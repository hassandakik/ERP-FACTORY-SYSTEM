import { and, desc, eq, isNull, notExists, or, sql } from "drizzle-orm";
import { factoryWorkerAdvances, factoryWorkers, vouchers } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";

/**
 * Worker advances that still need accounting: no payment voucher was ever made
 * for them (PAYMENT-ADV-<advance id>-..., deleted ones count as made), or they
 * have no cash account.
 */
export async function loadUnvoucheredAdvances(executor: Pick<DatabaseOrTransaction, "select">, companyId: number) {
  const paymentVoucher = executor
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        sql`starts_with(${vouchers.voucherNumber}, 'PAYMENT-ADV-' || ${factoryWorkerAdvances.id} || '-')`
      )
    );
  return executor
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
    .where(
      and(
        eq(factoryWorkerAdvances.companyId, companyId),
        or(isNull(factoryWorkerAdvances.cashAccountId), notExists(paymentVoucher))
      )
    )
    .orderBy(desc(factoryWorkerAdvances.advanceDate));
}
