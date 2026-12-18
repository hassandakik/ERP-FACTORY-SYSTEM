import { and, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { db, pool } from "../../db";
import { debitMinusCredit, signedOpeningBalance, sumMoney, toMoney } from "../../lib/money";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { ledgerAccounts, locations, voucherEntries, vouchers } from "@shared/schema";
import { monthlyStatementAccountIds } from "../../routes/reports/reportsLedgerRoutesMonthlyStatementAccountIds";

/**
 * Database reads behind the offline ledger and POS report routes
 * (routes/reports/offlineLedgerPosReportRoutes.ts): the repeatable-read
 * snapshot wrapper, the monthly and period ledger projections and the
 * company-scoped location lookup.
 */
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export async function repeatableRead<T>(work: () => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await runWithPinnedDbClient(client, work);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function ledgerAccount(companyId: number, accountId: number) {
  return db
    .select({
      id: ledgerAccounts.id,
      code: ledgerAccounts.code,
      name: ledgerAccounts.name,
      openingBalance: ledgerAccounts.openingBalance,
      openingBalanceSide: ledgerAccounts.openingBalanceSide,
    })
    .from(ledgerAccounts)
    .where(
      and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt))
    )
    .limit(1)
    .then((rows) => rows[0] ?? null);
}

async function openingBalance(
  companyId: number,
  accountIds: number[],
  account: NonNullable<Awaited<ReturnType<typeof ledgerAccount>>>,
  startDate: string,
  useBaseAmounts: boolean
) {
  const debit = useBaseAmounts
    ? sql<string>`COALESCE(SUM(NULLIF(COALESCE(${voucherEntries.baseDebitAmount}, ${voucherEntries.debitAmount}), 'NaN')), 0)::text`
    : sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.debitAmount}, 'NaN')), 0)::text`;
  const credit = useBaseAmounts
    ? sql<string>`COALESCE(SUM(NULLIF(COALESCE(${voucherEntries.baseCreditAmount}, ${voucherEntries.creditAmount}), 'NaN')), 0)::text`
    : sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.creditAmount}, 'NaN')), 0)::text`;
  const rows = await db
    .select({ debit, credit })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(
      and(
        inArray(voucherEntries.ledgerAccountId, accountIds),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        lt(vouchers.voucherDate, startDate)
      )
    );
  return toMoney(0)
    .minus(signedOpeningBalance(account.openingBalance, account.openingBalanceSide || "Dr"))
    .minus(debitMinusCredit(rows.map((row) => ({ debitAmount: row.debit, creditAmount: row.credit }))));
}

export async function monthlyProjection(companyId: number, accountId: number, startDate: string, endDate: string) {
  const account = await ledgerAccount(companyId, accountId);
  if (!account) return null;
  const accountIds = await monthlyStatementAccountIds(companyId, accountId);
  const opening = await openingBalance(companyId, accountIds, account, startDate, true);
  const monthExpression = sql<number>`EXTRACT(MONTH FROM ${vouchers.voucherDate})::int`;
  const rows = await db
    .select({
      month: monthExpression,
      debit: sql<string>`COALESCE(SUM(NULLIF(COALESCE(${voucherEntries.baseDebitAmount}, ${voucherEntries.debitAmount}), 'NaN')), 0)::text`,
      credit: sql<string>`COALESCE(SUM(NULLIF(COALESCE(${voucherEntries.baseCreditAmount}, ${voucherEntries.creditAmount}), 'NaN')), 0)::text`,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(
      and(
        inArray(voucherEntries.ledgerAccountId, accountIds),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        gte(vouchers.voucherDate, startDate),
        lte(vouchers.voucherDate, endDate)
      )
    )
    .groupBy(monthExpression);
  const byMonth = new Map(rows.map((row) => [Number(row.month), row]));
  let running = opening;
  const months = MONTH_NAMES.map((monthName, index) => {
    const row = byMonth.get(index + 1);
    const debit = toMoney(row?.debit ?? 0);
    const credit = toMoney(row?.credit ?? 0);
    running = running.plus(credit).minus(debit);
    return {
      month: index + 1,
      monthName,
      debit: debit.toNumber(),
      credit: credit.toNumber(),
      closingBalance: running.toNumber(),
    };
  });
  return {
    account: { id: account.id, code: account.code, name: account.name },
    openingBalance: opening.toNumber(),
    months,
    grandTotal: {
      debit: sumMoney(months.map((row) => row.debit)).toNumber(),
      credit: sumMoney(months.map((row) => row.credit)).toNumber(),
      closingBalance: running.toNumber(),
    },
    dateRange: { startDate, endDate },
  };
}

export async function periodProjection(
  companyId: number,
  accountId: number,
  year: number,
  month: number,
  startDate: string,
  endDate: string
) {
  const account = await ledgerAccount(companyId, accountId);
  if (!account) return null;
  const accountIds = await monthlyStatementAccountIds(companyId, accountId);
  const opening = await openingBalance(companyId, accountIds, account, startDate, false);
  const rows = await db
    .select({
      debit: sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.debitAmount}, 'NaN')), 0)::text`,
      credit: sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.creditAmount}, 'NaN')), 0)::text`,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(
      and(
        inArray(voucherEntries.ledgerAccountId, accountIds),
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        gte(vouchers.voucherDate, startDate),
        lte(vouchers.voucherDate, endDate)
      )
    );
  const debit = toMoney(rows[0]?.debit ?? 0);
  const credit = toMoney(rows[0]?.credit ?? 0);
  return {
    companyId,
    account: { id: account.id, code: account.code, name: account.name },
    startDate,
    endDate,
    year,
    month,
    monthName: MONTH_NAMES[month - 1],
    openingBalance: opening.toNumber(),
    totals: { debit: debit.toNumber(), credit: credit.toNumber() },
    closingBalance: opening.plus(credit).minus(debit).toNumber(),
  };
}

export async function findCompanyLocation(companyId: number, locationId: number) {
  return db
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(and(eq(locations.id, locationId), eq(locations.companyId, companyId)))
    .limit(1)
    .then((rows) => rows[0] ?? null);
}
