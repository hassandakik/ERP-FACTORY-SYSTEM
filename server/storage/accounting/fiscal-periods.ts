import {
  infrastructurePostingIdentity,
  insertInfrastructureVoucherTx,
} from "../../services/accounting/infrastructureVoucherIdentity";
import Decimal from "decimal.js";
import { eq, desc, sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import * as schema from "@shared/schema";
import { CLOSED_PERIOD_LOCK_NAMESPACE } from "../../services/accounting/closedPeriodGuard";
import { assertTransactionCompanyScope } from "../../services/security/transactionCompanyScope";
import { classifyAccountType } from "../../services/accounting/account/accountClassification";
import { writeAuditEvent } from "../../services/audit/auditService";
import {
  FiscalPeriodCloseError,
  nextIsoDay,
  signedOpening,
  profitAndLossTypesSql,
  ACCOUNTING_DATE,
  incomeExpenseBalanceThroughTx,
  type IncomeExpenseBalanceRow,
} from "./fiscal-periods-helpers";
export { FiscalPeriodCloseError, reopenFiscalPeriod, getFiscalPeriodClosures } from "./fiscal-periods-helpers";

/**
 * Closes a fiscal period: one journal moves every Income/Expense balance at
 * the period end (opening plus every entry dated, by effective date else
 * voucher date, on or before periodEndDate, earlier closing journals included)
 * to retained earnings, so each account is exactly zero after the close and
 * retained earnings move by exactly the net profit closed. Openings are left
 * in place (wave 12; earlier closes also zeroed them, which closed an opening
 * twice). The closed-period guard then locks the books through periodEndDate,
 * and the opening-balance lock freezes every master opening.
 *
 * Periods must be contiguous: after a close, the next starts the following
 * day; the first close must start no later than the earliest posted
 * Income/Expense entry, or entries before it would be locked without ever
 * being closed. All amounts are exact decimals.
 *
 * Deleted Income/Expense accounts (wave 17 A): one with a zero balance at the
 * period end is skipped (a closing line on it would be refused as
 * LEDGER_ACCOUNT_DELETED); one that still carries a balance refuses the close
 * (409, listing each account and its balance), since closing only the live
 * accounts would leave that balance in a closed year. Restore the account (or
 * move its balance with a journal in the open period) and close again.
 *
 * The close writes its audit row (fiscal_period_closures, action "create") in
 * the same transaction, so a closure never exists without its audit.
 */
export async function closeFiscalPeriod(
  companyId: number,
  periodStartDate: string,
  periodEndDate: string,
  retainedEarningsAccountId: number,
  closedByUserId: string,
  notes?: string,
  actor?: { username: string },
  reviewedClose?: {
    /** Executed AFTER acquiring the exclusive company period lock. */
    beforeClose: (tx: DbTransaction) => Promise<void>;
    /** Atomically attach audit evidence to the exact closing journal. */
    afterClose: (tx: DbTransaction, closure: schema.FiscalPeriodClosure) => Promise<void>;
  }
): Promise<schema.FiscalPeriodClosure> {
  return await db.transaction(async (tx) => {
    // Exclusive per-company lock: voucher writes hold the shared side (see
    // closedPeriodGuard), so no write can land in the period while its
    // balances are being totalled and closed.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${CLOSED_PERIOD_LOCK_NAMESPACE}, ${companyId})`);
    // The policy table is protected by FORCE ROW LEVEL SECURITY; the fiscal
    // writer must set the selected, membership-authorized company on THIS
    // transaction before reading policy, otherwise RLS would return no row
    // and a mandatory review could appear disabled.
    await assertTransactionCompanyScope(tx, companyId);
    // Company Owner can explicitly require independent dual approval for
    // ALL close entry points. Check policy under the same fiscal posting lock:
    // direct legacy API callers must not bypass reviewed-close enforcement.
    const reviewPolicy = await tx.execute(sql`
      SELECT enforce_reviewed_close FROM accounting_fiscal_review_policy
      WHERE company_id=${companyId} LIMIT 1
    `);
    const requiresReview =
      (reviewPolicy.rows[0] as { enforce_reviewed_close?: boolean } | undefined)?.enforce_reviewed_close === true;
    if (requiresReview && !reviewedClose)
      throw new FiscalPeriodCloseError(
        "This company requires two approved reviews: use the reviewed fiscal close endpoint.",
        409
      );
    // Reviewed close always validates inside the exclusive company lock,
    // even where legacy close remains permitted for compatibility.
    if (reviewedClose) await reviewedClose.beforeClose(tx);

    const existingClosures = await tx
      .select()
      .from(schema.fiscalPeriodClosures)
      .where(eq(schema.fiscalPeriodClosures.companyId, companyId))
      .orderBy(desc(schema.fiscalPeriodClosures.periodEndDate));
    if (existingClosures.some((closure) => closure.periodEndDate === periodEndDate)) {
      throw new FiscalPeriodCloseError(`Fiscal period ending ${periodEndDate} has already been closed`, 409);
    }
    const latest = existingClosures[0];
    if (latest) {
      const expectedStart = nextIsoDay(String(latest.periodEndDate));
      if (periodStartDate !== expectedStart) {
        throw new FiscalPeriodCloseError(
          `The books are closed through ${latest.periodEndDate}; the next period must start on ${expectedStart}`
        );
      }
    } else {
      const earlier = await tx.execute(sql`
        SELECT MIN(${ACCOUNTING_DATE})::text AS earliest
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id
        JOIN ledger_accounts la ON la.id = ve.ledger_account_id
        WHERE v.company_id = ${companyId}
          AND v.optional = false
          AND v.deleted_at IS NULL
          AND ${ACCOUNTING_DATE} < ${periodStartDate}
          AND LOWER(TRIM(la.account_type)) IN (${profitAndLossTypesSql()})
      `);
      const earliest = (earlier.rows[0] as { earliest: string | null } | undefined)?.earliest;
      if (earliest) {
        throw new FiscalPeriodCloseError(
          `Income or expense entries exist from ${earliest}, before the period start. Start the first closed period on or before ${earliest}.`
        );
      }
    }

    const allAccounts = await incomeExpenseBalanceThroughTx(tx, companyId, periodEndDate);
    const { accounts, balanceOf } = prepareClosingAccounts(allAccounts, periodEndDate);
    if (accounts.length === 0) throw new FiscalPeriodCloseError("No Income or Expense accounts found for this company");

    const lines: ClosingLine[] = [];
    let totalIncome = new Decimal(0);
    let totalExpense = new Decimal(0);
    let netDebitBalance = new Decimal(0);

    for (const account of accounts) {
      // Debit-positive balance; the closing line posts its opposite.
      const balance = balanceOf(account);
      if (classifyAccountType(account.account_type) === "income") totalIncome = totalIncome.minus(balance);
      else totalExpense = totalExpense.plus(balance);
      netDebitBalance = netDebitBalance.plus(balance);
      if (balance.isZero()) continue;
      lines.push({
        accountId: account.id,
        accountName: account.name,
        debit: balance.isNegative() ? balance.negated() : new Decimal(0),
        credit: balance.isPositive() ? balance : new Decimal(0),
      });
    }
    const netIncome = calculateNetIncome(totalIncome, totalExpense, netDebitBalance, lines, retainedEarningsAccountId);
    const voucherTotal = lines.reduce((sum, line) => sum.plus(line.debit), new Decimal(0));

    // A reopened period's earlier closing journal keeps its posting identity,
    // so each close of the same period gets its own attempt number.
    const attempts = await tx.execute(sql`
      SELECT COUNT(*)::int AS attempts FROM vouchers
      WHERE company_id = ${companyId} AND voucher_number LIKE ${`FISCAL-CLOSE-${periodEndDate}-%`}
    `);
    const attempt = Number((attempts.rows[0] as { attempts: number } | undefined)?.attempts ?? 0) + 1;

    const voucherNumber = `FISCAL-CLOSE-${periodEndDate}-${attempt}`;
    const { voucher: closingVoucher } = await insertInfrastructureVoucherTx(
      tx,
      {
        companyId,
        voucherNumber,
        voucherType: "Journal",
        voucherDate: periodEndDate,
        description: `Fiscal Period Close: ${periodStartDate} to ${periodEndDate}${notes ? ` - ${notes}` : ""}`,
        totalAmount: voucherTotal.toFixed(2),
        optional: false,
      },
      infrastructurePostingIdentity(
        "fiscal-period",
        `${companyId}:${periodStartDate}:${periodEndDate}`,
        `close-${attempt}`
      ),
      {
        retainedEarningsAccountId,
        lines: lines.map((line) => [line.accountId, line.debit.toFixed(2), line.credit.toFixed(2)]),
      }
    );

    if (lines.length > 0) {
      await tx.insert(schema.voucherEntries).values(
        lines.map((line) => ({
          voucherId: closingVoucher.id,
          ledgerAccountId: line.accountId,
          debitAmount: line.debit.toFixed(2),
          creditAmount: line.credit.toFixed(2),
          narration:
            line.accountId === retainedEarningsAccountId
              ? `${netIncome.isNegative() ? "Net Loss" : "Net Income"} for period ending ${periodEndDate}`
              : `Close ${line.accountName} for period ending ${periodEndDate}`,
        }))
      );
    }

    // Openings are left in place (wave 12): the closing line already includes
    // them, so zeroing them too closed each opening twice. An empty snapshot
    // records that this close changed no opening (null marks a legacy close).
    const openingSnapshot: schema.FiscalCloseOpeningBalance[] = [];

    const [closure] = await tx
      .insert(schema.fiscalPeriodClosures)
      .values({
        companyId,
        periodStartDate,
        periodEndDate,
        closedByUserId,
        closingVoucherId: closingVoucher.id,
        retainedEarningsAccountId,
        totalIncome: totalIncome.toFixed(2),
        totalExpense: totalExpense.toFixed(2),
        netIncome: netIncome.toFixed(2),
        status: "CLOSED",
        notes: notes || null,
        openingBalanceSnapshot: openingSnapshot,
      })
      .returning();

    await writeAuditEvent(
      {
        userId: closedByUserId,
        username: actor?.username || "unknown",
        companyId,
        action: "create",
        tableName: "fiscal_period_closures",
        recordId: closure.id,
        recordIdentifier: `${periodStartDate}..${periodEndDate}`,
        changes: {
          status: { old: null, new: "CLOSED" },
          closingVoucherId: { old: null, new: closingVoucher.id },
          voucherNumber: { old: null, new: voucherNumber },
          retainedEarningsAccountId: { old: null, new: retainedEarningsAccountId },
          totalIncome: { old: null, new: totalIncome.toFixed(2) },
          totalExpense: { old: null, new: totalExpense.toFixed(2) },
          netIncome: { old: null, new: netIncome.toFixed(2) },
        },
      },
      tx
    );

    if (reviewedClose) await reviewedClose.afterClose(tx, closure);
    return closure;
  });
}

// ---------------------------------------------------------------------------
// Exchange Rates
// ---------------------------------------------------------------------------

function prepareClosingAccounts(allAccounts: IncomeExpenseBalanceRow[], periodEndDate: string) {
  const balanceOf = (account: IncomeExpenseBalanceRow) =>
    signedOpening(account.account_type, account.opening_balance, account.opening_balance_side).plus(account.activity);
  const deletedWithBalance = allAccounts.filter((account) => account.deleted && !balanceOf(account).isZero());
  if (deletedWithBalance.length > 0) {
    const list = deletedWithBalance
      .map((account) => {
        const balance = balanceOf(account);
        return `${account.name} (#${account.id}): ${balance.abs().toFixed(2)} ${balance.isNegative() ? "Cr" : "Dr"}`;
      })
      .join("; ");
    throw new FiscalPeriodCloseError(
      `Deleted income or expense accounts still carry a balance at ${periodEndDate}: ${list}. Restore them or move their balance with a journal before closing.`,
      409
    );
  }
  // Deleted accounts with a zero balance need no closing line.
  const accounts = allAccounts.filter((account) => !account.deleted);
  return { accounts, balanceOf };
}

function calculateNetIncome(
  totalIncome: Decimal,
  totalExpense: Decimal,
  netDebitBalance: Decimal,
  lines: ClosingLine[],
  retainedEarningsAccountId: number
) {
  const netIncome = totalIncome.minus(totalExpense);
  if (!netDebitBalance.isZero()) {
    // A net debit balance (loss) is cleared by debiting retained earnings.
    lines.push({
      accountId: retainedEarningsAccountId,
      accountName: "Retained Earnings",
      debit: netDebitBalance.isPositive() ? netDebitBalance : new Decimal(0),
      credit: netDebitBalance.isNegative() ? netDebitBalance.negated() : new Decimal(0),
    });
  }
  return netIncome;
}

interface ClosingLine {
  accountId: number;
  accountName: string;
  debit: Decimal;
  credit: Decimal;
}
