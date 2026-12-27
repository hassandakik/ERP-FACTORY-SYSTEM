import { db } from "../../../db";
import { count, eq, and, desc, type SQL } from "drizzle-orm";
import { factoryAdvanceRepayments, factoryWorkerAdvances, factoryWorkers, ledgerAccounts } from "@shared/schema";

export async function loadAdvanceRepaymentsPage(conditions: SQL<unknown>[]) {
  const repaymentsFrom = () =>
    db
      .select({ n: count() })
      .from(factoryAdvanceRepayments)
      .innerJoin(factoryWorkerAdvances, eq(factoryAdvanceRepayments.advanceId, factoryWorkerAdvances.id))
      .innerJoin(factoryWorkers, eq(factoryAdvanceRepayments.workerId, factoryWorkers.id))
      .where(and(...conditions));
  const pageOfRepayments = (limit: number, offset: number) =>
    db
      .select({
        id: factoryAdvanceRepayments.id,
        advanceId: factoryAdvanceRepayments.advanceId,
        workerId: factoryAdvanceRepayments.workerId,
        repaymentDate: factoryAdvanceRepayments.repaymentDate,
        amount: factoryAdvanceRepayments.amount,
        cashAccountId: factoryAdvanceRepayments.cashAccountId,
        notes: factoryAdvanceRepayments.notes,
        createdAt: factoryAdvanceRepayments.createdAt,
        advanceDate: factoryWorkerAdvances.advanceDate,
        advanceAmount: factoryWorkerAdvances.amount,
        advanceRemainingBalance: factoryWorkerAdvances.remainingBalance,
        workerName: factoryWorkers.fullName,
        cashAccountName: ledgerAccounts.name,
      })
      .from(factoryAdvanceRepayments)
      .innerJoin(factoryWorkerAdvances, eq(factoryAdvanceRepayments.advanceId, factoryWorkerAdvances.id))
      .innerJoin(factoryWorkers, eq(factoryAdvanceRepayments.workerId, factoryWorkers.id))
      .leftJoin(ledgerAccounts, eq(factoryAdvanceRepayments.cashAccountId, ledgerAccounts.id))
      .where(and(...conditions))
      .orderBy(desc(factoryAdvanceRepayments.repaymentDate), desc(factoryAdvanceRepayments.id))
      .limit(limit)
      .offset(offset);
  return { pageOfRepayments, repaymentsFrom };
}
