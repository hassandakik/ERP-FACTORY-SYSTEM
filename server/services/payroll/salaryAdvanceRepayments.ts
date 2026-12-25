import { factoryWorkerAdvances, factoryWorkers, factoryAdvanceRepayments, vouchers } from "@shared/schema";
import { eq, and, inArray, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { db, type DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { findOrCreateWorkerAdvancesAccountTx } from "./advanceRepaymentAccounts";

/** Salary-deduction advances with their repayments, and the repayments that already have a voucher. */
async function loadSalaryAdvanceRepayments(companyId: number) {
  const allAdvances = await db
    .select()
    .from(factoryWorkerAdvances)
    .innerJoin(factoryWorkers, eq(factoryWorkerAdvances.workerId, factoryWorkers.id))
    .where(
      and(eq(factoryWorkerAdvances.companyId, companyId), eq(factoryWorkerAdvances.repaymentType, "salary_deduction"))
    );

  const advanceIds = allAdvances.map((r) => r.factory_worker_advances.id);
  const repayments =
    advanceIds.length > 0
      ? await db
          .select()
          .from(factoryAdvanceRepayments)
          .where(
            and(
              eq(factoryAdvanceRepayments.companyId, companyId),
              inArray(factoryAdvanceRepayments.advanceId, advanceIds)
            )
          )
      : [];

  const repayVouchers = await db
    .select({ voucherNumber: vouchers.voucherNumber })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        sql`(${vouchers.voucherNumber} LIKE 'RECEIPT-REPAY-%' OR ${vouchers.voucherNumber} LIKE 'REPAY-SAL-%')`
      )
    );

  const collectVoucheredRepayments = () => {
    const voucheredRepayIds = new Set<number>();
    for (const v of repayVouchers) {
      const m = v.voucherNumber.match(/^(?:RECEIPT-REPAY|REPAY-SAL)-(\d+)-/);
      if (m) voucheredRepayIds.add(parseInt(m[1]));
    }
    return voucheredRepayIds;
  };
  const voucheredRepayIds = collectVoucheredRepayments();

  const repaysByAdvId = new Map<number, typeof repayments>();
  for (const r of repayments) {
    const list = repaysByAdvId.get(r.advanceId) || [];
    list.push(r);
    repaysByAdvId.set(r.advanceId, list);
  }
  return { allAdvances, repaysByAdvId, voucheredRepayIds };
}

type SalaryAdvance = Awaited<ReturnType<typeof loadSalaryAdvanceRepayments>>["allAdvances"][number];

interface RepaymentAccounts {
  companyId: number;
  cashAccountId: number;
  payableAccountId: number;
  advancesAccountId: number;
}

/**
 * DR Factory Workers Salary Payable / CR Factory Worker Advances. A salary
 * deduction reduces the wage obligation; no cash moves.
 */
async function postRepaymentVoucherTx(
  tx: DbTransaction,
  accounts: RepaymentAccounts,
  { factory_worker_advances: adv, factory_workers: worker }: SalaryAdvance,
  repayment: { id: number; amount: Decimal; date: string }
) {
  const { companyId, payableAccountId, advancesAccountId } = accounts;
  const amount = repayment.amount.toFixed(2);
  const workerName = worker.fullName || `Worker #${adv.workerId}`;
  const narration = `Salary deduction repayment — ${workerName}: $${amount} (advance #${adv.id})`;
  await postErpVoucherTx(tx, {
    companyId,
    voucherNumber: `REPAY-SAL-${repayment.id}-1`,
    voucherType: "Journal",
    voucherDate: repayment.date,
    description: narration,
    currency: "USD",
    sourceModule: "FACTORY",
    lines: [
      { ledgerAccountId: payableAccountId, debit: amount, narration },
      { ledgerAccountId: advancesAccountId, credit: amount, narration },
    ],
    source: { type: "advance-repayment-salary", id: repayment.id },
  });
}

/** A paid advance without a repayment row gets one for its full amount, then its voucher. */
async function recordAndPostFullRepaymentTx(
  tx: DbTransaction,
  accounts: RepaymentAccounts,
  advance: SalaryAdvance,
  repaymentDate: string
) {
  const adv = advance.factory_worker_advances;
  const amount = toMoney(adv.amount);
  if (amount.lte(0)) return 0;

  const [repayment] = await tx
    .insert(factoryAdvanceRepayments)
    .values({
      companyId: accounts.companyId,
      advanceId: adv.id,
      workerId: adv.workerId,
      repaymentDate,
      amount: amount.toFixed(2),
      cashAccountId: accounts.cashAccountId,
      notes: "Auto-created by Repayment Audit",
    })
    .returning();
  await postRepaymentVoucherTx(tx, accounts, advance, { id: repayment.id, amount, date: repaymentDate });
  return 1;
}

/**
 * Posts the missing voucher of every salary-deduction repayment in one transaction,
 * and returns how many were posted.
 */
export async function postMissingSalaryRepaymentVouchers(input: {
  companyId: number;
  cashAccountId: number;
  repaymentDate: string;
  payableAccountId: number;
}) {
  const { companyId, repaymentDate } = input;
  const { allAdvances, repaysByAdvId, voucheredRepayIds } = await loadSalaryAdvanceRepayments(companyId);

  return db.transaction(async (tx) => {
    const advancesAccount = await findOrCreateWorkerAdvancesAccountTx(tx, companyId);
    const accounts = { ...input, advancesAccountId: advancesAccount.id };
    let posted = 0;

    for (const advance of allAdvances) {
      const adv = advance.factory_worker_advances;
      const advRepays = repaysByAdvId.get(adv.id) || [];
      const isPaid = adv.fullyPaid || toMoney(adv.remainingBalance).lte("0.005");

      if (advRepays.length === 0 && isPaid) {
        posted += await recordAndPostFullRepaymentTx(tx, accounts, advance, repaymentDate);
        continue;
      }
      for (const repay of advRepays) {
        const amount = toMoney(repay.amount);
        if (voucheredRepayIds.has(repay.id) || amount.lte(0)) continue;
        const date = repay.repaymentDate || repaymentDate;
        await postRepaymentVoucherTx(tx, accounts, advance, { id: repay.id, amount, date });
        posted++;
      }
    }
    return posted;
  });
}
