// Extracted from server/services/debug/importCycleDiagnosticFoundation.ts
import { db } from "../../db";
import { ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { MoneyDecimal, debitMinusCredit, toMoney } from "../../lib/money";

/** An opening balance signed for a debit-normal account: negative unless its side is "Dr" (the default). */
export const drOpening = (amount: string | null, side: string | null) =>
  (side || "Dr") === "Dr" ? toMoney(amount) : toMoney(amount).negated();

/** An opening balance signed for a credit-normal account: positive only when its side is "Cr". */
const crOpening = (amount: string | null, side: string | null) =>
  side === "Cr" ? toMoney(amount) : toMoney(amount).negated();

export async function getAccountTypeBalance(
  companyId: number,
  accountType: string,
  isLiability = false
): Promise<Decimal> {
  const accounts = await db
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.accountType, accountType),
        isNull(ledgerAccounts.deletedAt)
      )
    );

  let totalBalance = new MoneyDecimal(0);
  for (const account of accounts) {
    const entries = await db
      .select({
        creditAmount: voucherEntries.creditAmount,
        debitAmount: voucherEntries.debitAmount,
      })
      .from(voucherEntries)
      .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
      .where(
        and(
          eq(voucherEntries.ledgerAccountId, account.id),
          eq(vouchers.companyId, companyId),
          isNull(vouchers.deletedAt),
          eq(vouchers.optional, false)
        )
      );

    const movement = debitMinusCredit(entries);
    totalBalance = totalBalance.plus(
      isLiability
        ? crOpening(account.openingBalance, account.openingBalanceSide).minus(movement)
        : drOpening(account.openingBalance, account.openingBalanceSide).plus(movement)
    );
  }

  return totalBalance;
}

export async function getTransactionOnlyBalance(
  companyId: number,
  accountType: string,
  isLiability = true
): Promise<Decimal> {
  const result = await db
    .select({
      totalCredit: sql<string>`COALESCE(SUM(CAST(${voucherEntries.creditAmount} AS DECIMAL)), 0)`,
      totalDebit: sql<string>`COALESCE(SUM(CAST(${voucherEntries.debitAmount} AS DECIMAL)), 0)`,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .innerJoin(ledgerAccounts, eq(voucherEntries.ledgerAccountId, ledgerAccounts.id))
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.accountType, accountType),
        isNull(ledgerAccounts.deletedAt),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false)
      )
    );

  const net = toMoney(result[0]?.totalDebit).minus(toMoney(result[0]?.totalCredit));
  return isLiability ? net.negated() : net;
}
