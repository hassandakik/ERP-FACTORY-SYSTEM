// Extracted from ./fiscal-periods.ts
import Decimal from "decimal.js";
import { eq, and, desc, sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import { softDeleteVoucherTx } from "../../services/accounting/voucher/voucherSoftDelete";
import * as schema from "@shared/schema";
import { CLOSED_PERIOD_LOCK_NAMESPACE } from "../../services/accounting/closedPeriodGuard";
import { accountTypeNamesOf } from "../../services/accounting/account/accountClassification";
import { signedMasterOpening } from "../../services/accounting/balances/openingSide";

export class FiscalPeriodCloseError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400
  ) {
    super(message);
    this.name = "FiscalPeriodCloseError";
  }
}

export function nextIsoDay(isoDate: string): string {
  const next = new Date(`${isoDate}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/**
 * A P&L account's opening, debit positive, on the engine's one sideless-opening
 * rule (wave 17 A): a sideless opening takes the usual side of the account
 * type (Cr for income, Dr for expenses). It used to default to Dr, so a
 * sideless income opening was closed on the wrong side.
 */
export function signedOpening(accountType: string, openingBalance: string | null, side: string | null): Decimal {
  return new Decimal(signedMasterOpening("ledger", accountType, openingBalance, side).toFixed(2));
}

/**
 * Every income-statement account type the shared classifier knows (income and
 * expense: Income, Indirect Income, Revenue, Expense, Direct/Indirect Expense,
 * Government Taxes, ...), matched case-insensitively so a mis-cased type
 * ('EXPENSE') or the legacy "Revenue" is closed too.
 */
export const profitAndLossTypesSql = () =>
  sql.join(
    accountTypeNamesOf("income", "expense").map((type) => sql`${type}`),
    sql`, `
  );

export type IncomeExpenseBalanceRow = {
  id: number;
  name: string;
  account_type: string;
  opening_balance: string | null;
  opening_balance_side: string | null;
  deleted: boolean;
  activity: string;
};

/** The date an entry counts on: its effective date when set, else its voucher date (wave 12). */
export const ACCOUNTING_DATE = sql`COALESCE(v.effective_date, v.voucher_date)`;

/**
 * Debit-positive balance of every Income/Expense account through a date, exact:
 * its opening plus every posted entry dated (effective date, else voucher date)
 * on or before it, earlier closing journals included. The closing line is the
 * opposite of this balance, so after the close every Income/Expense account is
 * exactly zero at the period end, whatever earlier closes did (wave 12: a close
 * no longer zeroes openings, which used to close an opening twice).
 */
export async function incomeExpenseBalanceThroughTx(
  tx: DbTransaction,
  companyId: number,
  throughDate: string
): Promise<IncomeExpenseBalanceRow[]> {
  const result = await tx.execute<IncomeExpenseBalanceRow>(sql`
    SELECT la.id, la.name, la.account_type, la.opening_balance::text AS opening_balance, la.opening_balance_side,
           (la.deleted_at IS NOT NULL) AS deleted,
           COALESCE((
             SELECT SUM(ve.debit_amount::numeric - ve.credit_amount::numeric)
             FROM voucher_entries ve
             JOIN vouchers v ON v.id = ve.voucher_id
             WHERE ve.ledger_account_id = la.id
               AND v.company_id = ${companyId}
               AND v.optional = false
               AND v.deleted_at IS NULL
               AND ${ACCOUNTING_DATE} <= ${throughDate}
           ), 0)::text AS activity
    FROM ledger_accounts la
    WHERE la.company_id = ${companyId}
      AND LOWER(TRIM(la.account_type)) IN (${profitAndLossTypesSql()})
    ORDER BY la.id
  `);
  return result.rows;
}

/**
 * Debit-positive period activity of every Income/Expense account, exact, by
 * voucher date: used only to reconstruct the openings a legacy close (one
 * recorded before snapshots existed, which dated by voucher_date) zeroed.
 */
async function incomeExpenseActivityTx(
  tx: DbTransaction,
  companyId: number,
  periodStartDate: string,
  periodEndDate: string
): Promise<IncomeExpenseBalanceRow[]> {
  const result = await tx.execute<IncomeExpenseBalanceRow>(sql`
    SELECT la.id, la.name, la.account_type, la.opening_balance::text AS opening_balance, la.opening_balance_side,
           (la.deleted_at IS NOT NULL) AS deleted,
           COALESCE((
             SELECT SUM(ve.debit_amount::numeric - ve.credit_amount::numeric)
             FROM voucher_entries ve
             JOIN vouchers v ON v.id = ve.voucher_id
             WHERE ve.ledger_account_id = la.id
               AND v.company_id = ${companyId}
               AND v.optional = false
               AND v.deleted_at IS NULL
               AND v.voucher_date BETWEEN ${periodStartDate} AND ${periodEndDate}
           ), 0)::text AS activity
    FROM ledger_accounts la
    WHERE la.company_id = ${companyId}
      AND LOWER(TRIM(la.account_type)) IN (${profitAndLossTypesSql()})
    ORDER BY la.id
  `);
  return result.rows;
}

/**
 * Reopens the most recent closed period: the closing journal is soft-deleted
 * (under the closed-period override, inside this transaction only), the
 * Income/Expense opening balances the close zeroed are restored, and the
 * closure is removed, which lifts the lock back to the previous close.
 * Closures made before snapshots existed get their opening balances
 * reconstructed from the closing journal minus the period's activity.
 */
export async function reopenFiscalPeriod(
  companyId: number,
  closureId: number,
  // Phase 21 (B): the caller's reopen audit, written on this transaction.
  auditTx?: (tx: DbTransaction, closure: schema.FiscalPeriodClosure) => Promise<void>
): Promise<schema.FiscalPeriodClosure> {
  return await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${CLOSED_PERIOD_LOCK_NAMESPACE}, ${companyId})`);

    const closures = await tx
      .select()
      .from(schema.fiscalPeriodClosures)
      .where(eq(schema.fiscalPeriodClosures.companyId, companyId))
      .orderBy(desc(schema.fiscalPeriodClosures.periodEndDate));
    const closure = closures.find((candidate) => candidate.id === closureId);
    if (!closure) throw new FiscalPeriodCloseError("Fiscal period closure not found", 404);
    if (closures[0]?.id !== closure.id) {
      throw new FiscalPeriodCloseError(
        `Only the latest closed period can be reopened (ending ${closures[0]?.periodEndDate})`,
        409
      );
    }

    await tx.execute(sql`SELECT set_config('app.closed_period_override', 'on', true)`);

    let restore = closure.openingBalanceSnapshot ?? null;
    if (!restore) {
      // Legacy closure: opening = closing-line balance minus period activity.
      const closingLines = await tx
        .select()
        .from(schema.voucherEntries)
        .where(eq(schema.voucherEntries.voucherId, closure.closingVoucherId));
      const closedBalances = new Map<number, Decimal>();

      const aggregateClosingEntries = () => {
        for (const line of closingLines) {
          if (!line.ledgerAccountId || line.ledgerAccountId === closure.retainedEarningsAccountId) continue;
          const balance = new Decimal(line.creditAmount || "0").minus(line.debitAmount || "0");
          closedBalances.set(
            line.ledgerAccountId,
            (closedBalances.get(line.ledgerAccountId) ?? new Decimal(0)).plus(balance)
          );
        }
      };
      aggregateClosingEntries();
      await softDeleteVoucherTx(tx, closure.closingVoucherId);
      const activity = await incomeExpenseActivityTx(
        tx,
        companyId,
        String(closure.periodStartDate),
        String(closure.periodEndDate)
      );
      restore = computeClosedBalances();

      function computeClosedBalances() {
        const balances: NonNullable<schema.FiscalPeriodClosure["openingBalanceSnapshot"]> = [];
        for (const account of activity) {
          const opening = (closedBalances.get(account.id) ?? new Decimal(0)).minus(account.activity);
          if (opening.isZero()) continue;
          balances.push({
            accountId: account.id,
            openingBalance: opening.abs().toFixed(2),
            openingBalanceSide: opening.isNegative() ? "Cr" : "Dr",
          });
        }
        return balances;
      }
    } else {
      await softDeleteVoucherTx(tx, closure.closingVoucherId);
    }

    for (const entry of restore) {
      const [account] = await tx
        .select({ openingBalance: schema.ledgerAccounts.openingBalance })
        .from(schema.ledgerAccounts)
        .where(and(eq(schema.ledgerAccounts.id, entry.accountId), eq(schema.ledgerAccounts.companyId, companyId)))
        .for("update");
      if (!account) continue;
      if (!new Decimal(account.openingBalance || "0").isZero()) {
        throw new FiscalPeriodCloseError(
          `Account ${entry.accountId} has a new opening balance since the close; reopening would overwrite it`,
          409
        );
      }
      await tx
        .update(schema.ledgerAccounts)
        .set({ openingBalance: entry.openingBalance, openingBalanceSide: entry.openingBalanceSide })
        .where(eq(schema.ledgerAccounts.id, entry.accountId));
    }

    await tx.delete(schema.fiscalPeriodClosures).where(eq(schema.fiscalPeriodClosures.id, closure.id));
    if (auditTx) await auditTx(tx, closure);
    return closure;
  });
}

export async function getFiscalPeriodClosures(companyId: number): Promise<schema.FiscalPeriodClosure[]> {
  return await db
    .select()
    .from(schema.fiscalPeriodClosures)
    .where(eq(schema.fiscalPeriodClosures.companyId, companyId))
    .orderBy(sql`${schema.fiscalPeriodClosures.periodEndDate} DESC`);
}
