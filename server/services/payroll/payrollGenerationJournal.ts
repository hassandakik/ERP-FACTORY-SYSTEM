// Accounting journal for factory payroll bulk generation (see ./factoryPayrollBulkGeneration.ts).
import type { DbTransaction } from "../../db";
import { moneyFromCents } from "../accounting/payrollAccountingAmounts";
import { eq, and, sql } from "drizzle-orm";
import { vouchers } from "@shared/schema";
import type { findOrCreateLedger } from "../../routes/payroll/core/_helpers";
import { retireVouchersTx, sessionRetirementActor } from "../accounting/voucher-retirement/voucherRetirement";
import {
  postErpVoucherTx,
  sessionPostingActor,
  type ErpVoucherLine,
} from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { defined } from "@shared/defined";

/** The exact persisted two-decimal worker values used by accounting. */
export type PayrollWorkerExpense = { workerId: number; workerName: string; salAmt: string; bonAmt: string };

/** Whose session posts and retires the vouchers (the request, in the route). */
export type SessionActorSource = { session?: { userId?: string | number | null; username?: string | null } | null };

type PayrollLedger = Awaited<ReturnType<typeof findOrCreateLedger>>;

/** Accounting: Dr per-worker Salary/Bonus Expense / Cr Payroll Payable (net) / Cr Factory Worker Advances. */
export async function postPayrollGenerationJournalTx(
  tx: DbTransaction,
  actorSource: SessionActorSource,
  {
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
  }: {
    companyId: number;
    periodStart: string;
    periodEnd: string;
    count: number;
    totalNetCents: number;
    totalAdvanceDeductionsCents: number;
    workerExpenses: PayrollWorkerExpense[];
    workerAccCache: Map<number, { salaryId: number; bonusId: number }>;
    payableAccGen: PayrollLedger;
    advancesAccGen: PayrollLedger;
  }
) {
  const totalGrossCents = totalNetCents + totalAdvanceDeductionsCents;
  if (totalGrossCents > 0) {
    // ── Dedup guard: remove any existing PAYROLL-GEN vouchers for this period ──
    // Prevents duplicate expense vouchers when payroll is regenerated (e.g. after a data pull).
    const staleGenVouchers = await tx
      .select({ id: vouchers.id })
      .from(vouchers)
      .where(
        and(
          eq(vouchers.companyId, companyId),
          sql`${vouchers.voucherNumber} LIKE 'PAYROLL-GEN-%'`,
          eq(vouchers.voucherDate, periodStart),
          sql`${vouchers.description} LIKE ${"%" + periodEnd + "%"}`
        )
      );
    if (staleGenVouchers.length > 0) {
      const vIds = staleGenVouchers.map((v) => v.id);
      // Rebuilt PAYROLL-GEN vouchers can have a durable accounting posting
      // identity that references the voucher with ON DELETE RESTRICT. Remove
      // that marker first so regeneration can safely replace old vouchers.
      // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
      await retireVouchersTx(tx, {
        companyId,
        voucherIds: vIds,
        reason: "payroll-generation-rebuild",
        actor: sessionRetirementActor(actorSource),
      });
    }

    const desc = `Payroll expense: ${count} worker${count !== 1 ? "s" : ""} (${periodStart} – ${periodEnd})`;
    // Phase 22 (B): through the central engine. The PAYROLL-GEN- prefix is
    // kept (the dedup guard above, the integrity diagnostic and the
    // worker-statement repair find the journal by it), with the company
    // and period as a deterministic suffix instead of Date.now() (voucher
    // numbers are unique across companies). A rebuild retires the
    // old journal first, which releases its number and posting identity.
    const journalLines: ErpVoucherLine[] = [];
    // DR entries per worker (one salary line + one bonus line each)
    for (const { workerName, workerId, salAmt, bonAmt } of workerExpenses) {
      const accs = defined(workerAccCache.get(workerId), `payroll accounts for worker ${workerId}`);
      journalLines.push({
        ledgerAccountId: accs.salaryId,
        debit: salAmt,
        narration: `Salary - ${workerName} (${periodStart} – ${periodEnd})`,
      });
      journalLines.push({
        ledgerAccountId: accs.bonusId,
        debit: bonAmt,
        narration: `Bonus - ${workerName} (${periodStart} – ${periodEnd})`,
      });
    }
    journalLines.push({
      ledgerAccountId: payableAccGen.id,
      credit: moneyFromCents(totalNetCents),
      narration: desc,
    });
    // Credit Factory Worker Advances to reduce the asset as deductions are settled
    journalLines.push({
      ledgerAccountId: advancesAccGen.id,
      credit: moneyFromCents(totalAdvanceDeductionsCents),
      narration: `Advance deductions settled - ${count} worker${count !== 1 ? "s" : ""} (${periodStart} – ${periodEnd})`,
    });
    await postErpVoucherTx(tx, {
      companyId,
      voucherNumber: `PAYROLL-GEN-${companyId}-${periodStart}-${periodEnd}`,
      voucherType: "Journal",
      voucherDate: periodStart,
      description: desc,
      sourceModule: "FACTORY",
      lines: journalLines,
      source: { type: "payroll-generation", id: `${companyId}:${periodStart}:${periodEnd}` },
      actor: sessionPostingActor(actorSource, "Payroll generation"),
    });
  }
}
