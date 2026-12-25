import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { factoryAdvanceRepayments, factoryPayrolls, factoryWorkerAdvances, vouchers } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { retireVouchersTx, type sessionRetirementActor } from "../accounting/voucher-retirement/voucherRetirement";

type RetirementActor = ReturnType<typeof sessionRetirementActor>;

/**
 * The company's live vouchers matching a number pattern. A retired voucher keeps its
 * number prefix, so without the deleted_at filter every later run re-counted it as deleted.
 */
function liveCompanyVouchers(companyId: number, numberMatches: SQL) {
  return and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), numberMatches);
}

function getPeriodEnd(periodMatch: RegExpMatchArray | null | undefined) {
  return periodMatch ? periodMatch[2] : null;
}

/** Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted. Returns how many. */
async function retireOrphansTx(tx: DbTransaction, companyId: number, voucherIds: number[], actor: RetirementActor) {
  if (voucherIds.length > 0) {
    await retireVouchersTx(tx, { companyId, voucherIds, reason: "worker-statement-orphan-repair", actor });
  }
  return voucherIds.length;
}

/** The id in numbers such as PAYMENT-PAY-{id}-{ts}. */
function referencedId(voucherNumber: string) {
  return parseInt(voucherNumber.split("-")[2]);
}

/**
 * PAYMENT-PAY-{payrollId}-{ts} should exist only when the payroll is PAID. If it
 * is DRAFT, APPROVED or deleted, the voucher is orphaned.
 */
async function findOrphanedPaymentVouchersTx(tx: DbTransaction, companyId: number) {
  const payVouchers = await tx
    .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber })
    .from(vouchers)
    .where(liveCompanyVouchers(companyId, sql`${vouchers.voucherNumber} LIKE 'PAYMENT-PAY-%'`));

  const orphanedIds: number[] = [];
  for (const v of payVouchers) {
    const payrollId = referencedId(v.voucherNumber);
    if (!payrollId || isNaN(payrollId)) {
      orphanedIds.push(v.id);
      continue;
    }
    const [payroll] = await tx
      .select({ status: factoryPayrolls.status })
      .from(factoryPayrolls)
      .where(and(eq(factoryPayrolls.id, payrollId), eq(factoryPayrolls.companyId, companyId)));
    if (!payroll || payroll.status !== "PAID") orphanedIds.push(v.id);
  }
  return orphanedIds;
}

/** PAYMENT-ADV-{advanceId}-{ts} is orphaned when its advance was deleted. */
async function findOrphanedAdvanceVouchersTx(tx: DbTransaction, companyId: number) {
  const advVouchers = await tx
    .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber })
    .from(vouchers)
    .where(liveCompanyVouchers(companyId, sql`${vouchers.voucherNumber} LIKE 'PAYMENT-ADV-%'`));

  const orphanedIds: number[] = [];
  for (const v of advVouchers) {
    const advanceId = referencedId(v.voucherNumber);
    if (!advanceId || isNaN(advanceId)) {
      orphanedIds.push(v.id);
      continue;
    }
    const [advance] = await tx
      .select({ id: factoryWorkerAdvances.id })
      .from(factoryWorkerAdvances)
      .where(and(eq(factoryWorkerAdvances.id, advanceId), eq(factoryWorkerAdvances.companyId, companyId)));
    if (!advance) orphanedIds.push(v.id);
  }
  return orphanedIds;
}

/**
 * REPAY-SAL-{repaymentId}-{ts} and RECEIPT-REPAY-{repaymentId}-{ts} are orphaned when
 * the repayment was deleted (e.g. via Reverse Advance) but the voucher was not.
 */
async function findOrphanedRepaymentVouchersTx(tx: DbTransaction, companyId: number) {
  const repayVouchers = await tx
    .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber })
    .from(vouchers)
    .where(
      liveCompanyVouchers(
        companyId,
        sql`(${vouchers.voucherNumber} LIKE 'REPAY-SAL-%' OR ${vouchers.voucherNumber} LIKE 'RECEIPT-REPAY-%')`
      )
    );

  const orphanedIds: number[] = [];
  for (const v of repayVouchers) {
    const m = v.voucherNumber.match(/^(?:REPAY-SAL|RECEIPT-REPAY)-(\d+)-/);
    if (!m) {
      orphanedIds.push(v.id);
      continue;
    }
    const [repayment] = await tx
      .select({ id: factoryAdvanceRepayments.id })
      .from(factoryAdvanceRepayments)
      .where(eq(factoryAdvanceRepayments.id, parseInt(m[1])));
    if (!repayment) orphanedIds.push(v.id);
  }
  return orphanedIds;
}

/**
 * PAYROLL-GEN-{ts} is orphaned when no payroll of the company covers its period: every
 * payroll of the batch was deleted or undone individually.
 */
async function findOrphanedGenerationVouchersTx(tx: DbTransaction, companyId: number) {
  const genVouchers = await tx
    .select({ id: vouchers.id, voucherDate: vouchers.voucherDate, description: vouchers.description })
    .from(vouchers)
    .where(liveCompanyVouchers(companyId, sql`${vouchers.voucherNumber} LIKE 'PAYROLL-GEN-%'`));

  const orphanedIds: number[] = [];
  for (const v of genVouchers) {
    // Parse periodEnd from description: "Payroll expense: N workers (YYYY-MM-DD – YYYY-MM-DD)"
    const periodMatch = (v.description as string | null)?.match(/\((\d{4}-\d{2}-\d{2})\s*[–-]\s*(\d{4}-\d{2}-\d{2})\)/);
    const periodStart = v.voucherDate as string;
    const periodEnd = getPeriodEnd(periodMatch);

    const whereConditions = [eq(factoryPayrolls.companyId, companyId), eq(factoryPayrolls.periodStart, periodStart)];
    if (periodEnd) whereConditions.push(eq(factoryPayrolls.periodEnd, periodEnd));

    const [payrollExists] = await tx
      .select({ id: factoryPayrolls.id })
      .from(factoryPayrolls)
      .where(and(...whereConditions))
      .limit(1);
    if (!payrollExists) orphanedIds.push(v.id);
  }
  return orphanedIds;
}

/**
 * Takes the vouchers of payroll and advance events that were since undone or deleted
 * out of the books, all in one transaction. Repayment and generation vouchers are
 * retired too but were never part of the reported counts.
 */
export async function retireOrphanedPayrollVouchers(companyId: number, actor: RetirementActor) {
  return db.transaction(async (tx) => {
    const paymentIds = await findOrphanedPaymentVouchersTx(tx, companyId);
    const deletedPayrollVouchers = await retireOrphansTx(tx, companyId, paymentIds, actor);
    const advanceIds = await findOrphanedAdvanceVouchersTx(tx, companyId);
    const deletedAdvanceVouchers = await retireOrphansTx(tx, companyId, advanceIds, actor);
    await retireOrphansTx(tx, companyId, await findOrphanedRepaymentVouchersTx(tx, companyId), actor);
    await retireOrphansTx(tx, companyId, await findOrphanedGenerationVouchersTx(tx, companyId), actor);
    return { deletedPayrollVouchers, deletedAdvanceVouchers };
  });
}
