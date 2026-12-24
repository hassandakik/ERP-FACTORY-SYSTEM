import { db } from "../../../db";
import {
  getDuePeriods,
  getRentalBillingDay,
  getUtcTodayString,
  getRentalPeriodExpectedAmount,
  rentalBillingTerms,
} from "../../../services/rental/rentalPeriodService";
import { propertyContracts, propertyMonthlyLedger } from "@shared/schema";
import { eq, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney, type MoneyInput } from "../../../lib/money";

export async function ensureMonthlyLedgerRows(
  contractId: number,
  asOfDate?: string,
  executor: import("../../../db").DatabaseOrTransaction = db
) {
  const [contract] = await executor.select().from(propertyContracts).where(eq(propertyContracts.id, contractId));
  if (!contract || contract.status !== "ACTIVE") return;

  const terms = rentalBillingTerms(contract);
  const billingDay = getRentalBillingDay(contract.startDate as string, contract.id, terms);
  const targetDate = asOfDate ?? getUtcTodayString();

  // Get all periods whose billing date has arrived as of targetDate.
  // getDuePeriods uses the contract's startDate and billingDay to determine
  // which month/year periods should have ledger rows.
  const duePeriods = getDuePeriods(contract.startDate as string, billingDay, targetDate, contract.id, terms);
  if (duePeriods.length === 0) return;

  // Upsert each period: insert new rows; update expectedAmount if it was stored as 0
  // (handles the case where a row was created before the contract amount was set).
  // One statement for every period: each (year, month) is due once.
  await executor
    .insert(propertyMonthlyLedger)
    .values(
      duePeriods.map(({ year, month }) => ({
        companyId: contract.companyId,
        module: contract.module,
        contractId: contract.id,
        unitId: contract.unitId,
        year,
        month,
        expectedAmount: getRentalPeriodExpectedAmount(contract.id, year, month, contract.rentalAmount, terms),
        paidAmount: "0",
      }))
    )
    .onConflictDoUpdate({
      target: [propertyMonthlyLedger.contractId, propertyMonthlyLedger.year, propertyMonthlyLedger.month],
      set: {
        expectedAmount: sql`CASE
          WHEN ${propertyMonthlyLedger.expectedAmount}::numeric = 0
          THEN EXCLUDED.expected_amount
          ELSE ${propertyMonthlyLedger.expectedAmount}
        END`,
      },
    });
}

type MonthlyLedgerRow = typeof propertyMonthlyLedger.$inferSelect;

/**
 * Phase 19 (B), PE2: the monthly rent rows of a contract for a read (the unit
 * detail and the statement export), without writing. Stored rows are returned
 * as they are; a due period with no stored row is computed in memory (its
 * synthetic id is negative and `virtual` is true), and a due stored row whose
 * expected amount is 0 shows the contract's rent, as ensureMonthlyLedgerRows
 * would store it. Rows are created only by the writers (payments, the monthly
 * run, the due-rental posting).
 */
export async function monthlyLedgerRowsForRead(
  contractId: number,
  asOfDate?: string
): Promise<Array<MonthlyLedgerRow & { virtual?: boolean }>> {
  const stored = await db
    .select()
    .from(propertyMonthlyLedger)
    .where(eq(propertyMonthlyLedger.contractId, contractId))
    .orderBy(propertyMonthlyLedger.year, propertyMonthlyLedger.month);
  const [contract] = await db.select().from(propertyContracts).where(eq(propertyContracts.id, contractId));
  if (!contract || contract.status !== "ACTIVE") return stored;

  const terms = rentalBillingTerms(contract);
  const billingDay = getRentalBillingDay(contract.startDate as string, contract.id, terms);
  const due = getDuePeriods(
    contract.startDate as string,
    billingDay,
    asOfDate ?? getUtcTodayString(),
    contract.id,
    terms
  );
  const key = (year: number, month: number) => year * 100 + month;
  const dueKeys = new Set(due.map((period) => key(period.year, period.month)));
  const byPeriod = new Map(stored.map((row) => [key(row.year, row.month), row]));
  const rows: Array<MonthlyLedgerRow & { virtual?: boolean }> = stored.map((row) =>
    dueKeys.has(key(row.year, row.month)) && toMoney(row.expectedAmount).isZero()
      ? {
          ...row,
          expectedAmount: getRentalPeriodExpectedAmount(contract.id, row.year, row.month, contract.rentalAmount, terms),
        }
      : row
  );
  for (const period of due) {
    if (byPeriod.has(key(period.year, period.month))) continue;
    rows.push({
      id: -key(period.year, period.month),
      companyId: contract.companyId,
      module: contract.module,
      contractId: contract.id,
      unitId: contract.unitId,
      year: period.year,
      month: period.month,
      expectedAmount: getRentalPeriodExpectedAmount(
        contract.id,
        period.year,
        period.month,
        contract.rentalAmount,
        terms
      ),
      paidAmount: "0",
      notes: null,
      accrualVoucherId: null,
      usedPrepaidAccount: false,
      usedAdvanceAccount: false,
      createdAt: new Date(0),
      virtual: true,
    });
  }
  return rows.sort((a, b) => key(a.year, a.month) - key(b.year, b.month));
}

// ── Oldest unpaid month finder ─────────────────────────────────────────────
// Returns the earliest past-or-current month for this contract that still has
// an outstanding balance.  Falls back to (fallbackYear, fallbackMonth) when
// every recorded month is fully paid.
export async function findEarliestOutstandingMonth(
  contractId: number,
  fallbackYear: number,
  fallbackMonth: number
): Promise<{ year: number; month: number }> {
  const rows = await db
    .select({
      year: propertyMonthlyLedger.year,
      month: propertyMonthlyLedger.month,
      paidAmount: propertyMonthlyLedger.paidAmount,
      expectedAmount: propertyMonthlyLedger.expectedAmount,
    })
    .from(propertyMonthlyLedger)
    .where(eq(propertyMonthlyLedger.contractId, contractId))
    .orderBy(propertyMonthlyLedger.year, propertyMonthlyLedger.month);

  const now = new Date();
  const nowYear = now.getUTCFullYear();
  const nowMonth = now.getUTCMonth() + 1;

  for (const row of rows) {
    // Only consider past and current months (not future prepaid months)
    const isPastOrCurrent = row.year < nowYear || (row.year === nowYear && row.month <= nowMonth);
    if (!isPastOrCurrent) continue;

    const outstanding = toMoney(row.expectedAmount as string).minus(toMoney(row.paidAmount as string));
    if (outstanding.gt("0.005")) {
      return { year: row.year, month: row.month };
    }
  }

  return { year: fallbackYear, month: fallbackMonth };
}

// ── Smart allocation builder ───────────────────────────────────────────────
// Builds the list of (year, month, chunk) allocations for a payment, starting
// from (startYear, startMonth) but SKIPPING any month that is already fully
// paid or fully prepaid, so the payment cascades to the next unpaid month.
//
// "Fully paid" rules:
//   • Current / past month  → paidAmount >= expectedAmount (standard due month)
//   • Future month          → paidAmount >= rentalAmount   (already prepaid in full)
export async function buildAllocations(
  contractId: number,
  startYear: number,
  startMonth: number,
  totalAmount: MoneyInput,
  rentalAmount: MoneyInput
): Promise<Array<{ year: number; month: number; chunk: string }>> {
  // Load all existing ledger rows for this contract so we can check balances
  const existingRows = await db
    .select({
      year: propertyMonthlyLedger.year,
      month: propertyMonthlyLedger.month,
      paidAmount: propertyMonthlyLedger.paidAmount,
      expectedAmount: propertyMonthlyLedger.expectedAmount,
    })
    .from(propertyMonthlyLedger)
    .where(eq(propertyMonthlyLedger.contractId, contractId));

  const ledgerMap = new Map<string, { paid: Decimal; expected: Decimal }>();
  for (const row of existingRows) {
    ledgerMap.set(`${row.year}-${row.month}`, {
      paid: toMoney(row.paidAmount as string),
      expected: toMoney(row.expectedAmount as string),
    });
  }

  const now = new Date();
  const nowYear = now.getUTCFullYear();
  const nowMonth = now.getUTCMonth() + 1;

  const allocations: Array<{ year: number; month: number; chunk: string }> = [];
  // Exact decimals at cents: each chunk is stored, and the chunks must add up
  // to the payment exactly.
  const rental = toMoney(rentalAmount);
  let remaining = toMoney(totalAmount).toDecimalPlaces(2);
  let ay = startYear,
    am = startMonth;
  let skipped = 0; // guard against infinite loops of already-paid months

  while (remaining.gt("0.005")) {
    const isFuture = ay > nowYear || (ay === nowYear && am > nowMonth);
    const existing = ledgerMap.get(`${ay}-${am}`);

    const outstanding = monthCapacity(existing, isFuture, rental, remaining);

    if (outstanding.lte("0.005")) {
      // Already fully paid — skip this month and try the next
      am++;
      if (am > 12) {
        am = 1;
        ay++;
      }
      skipped++;
      if (skipped > 500) break; // absolute safety cap
      continue;
    }

    skipped = 0; // reset skip counter once we found an allocatable month
    const chunk = MoneyDecimal.min(remaining, outstanding).toDecimalPlaces(2);
    allocations.push({ year: ay, month: am, chunk: chunk.toFixed(2) });
    remaining = remaining.minus(chunk);
    am++;
    if (am > 12) {
      am = 1;
      ay++;
    }
    if (allocations.length >= 120) break; // safety cap ~10 years
  }

  return allocations;
}

function monthCapacity(
  existing: { paid: Decimal; expected: Decimal } | undefined,
  isFuture: boolean,
  rental: Decimal,
  remaining: Decimal
) {
  if (!existing) return rental.gt(0) ? rental : remaining;
  // Prepayments use the contractual rent. Due months use the actual ledger expectation.
  const due = isFuture ? rental : existing.expected;
  return MoneyDecimal.max(0, due.minus(existing.paid));
}
