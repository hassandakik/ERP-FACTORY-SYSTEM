import { toMoney, type MoneyInput } from "../../../lib/money";
import { getRentalPeriodExpectedAmount } from "../../../services/rental/rentalPeriodService";
import { contractBillingSchedule, type BillingScheduleContract } from "./contractBillingSchedule";

type Period = { year: number; month: number; expectedAmount: MoneyInput };
type CoveragePeriod = Period & { effectivePaidAmount: MoneyInput };
type CoverageContract = BillingScheduleContract & { endDate?: string | Date | null };
const iso = (value: string | Date) =>
  typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
const dayBefore = (date: string) => {
  const parsed = new Date(date + "T00:00:00Z");
  parsed.setUTCDate(parsed.getUTCDate() - 1);
  return parsed.toISOString().slice(0, 10);
};

/** Coverage stops at the first unpaid or partially paid period. Future scheduled
 * payments and unallocated credit cannot increase the paid-through date. */
export function rentalPaymentCoverage(contract: CoverageContract, rows: readonly CoveragePeriod[]) {
  const schedule = contractBillingSchedule(contract);
  const start = iso(contract.startDate);
  const end = contract.endDate ? iso(contract.endDate) : null;
  const byMonth = new Map(rows.map((row) => [row.year * 100 + row.month, row]));
  let year = Number(start.slice(0, 4)),
    month = Number(start.slice(5, 7));
  let paidThrough: string | null = null;
  for (let i = 0; i < 1200; i++) {
    const due = schedule.dueDate(year, month);
    if (end && due > end) return { paidThrough, nextPaymentDueDate: null };
    const row = byMonth.get(year * 100 + month);
    const stored = row ? toMoney(row.expectedAmount) : toMoney(0);
    const expected = stored.isZero()
      ? toMoney(getRentalPeriodExpectedAmount(contract.id, year, month, contract.rentalAmount, schedule.terms))
      : stored;
    if (!row || expected.lte(0) || toMoney(row.effectivePaidAmount).lt(expected))
      return { paidThrough, nextPaymentDueDate: due };
    if (++month === 13) {
      month = 1;
      year++;
    }
    const next = schedule.dueDate(year, month);
    const coveredEnd = dayBefore(next);
    paidThrough = end && end < coveredEnd ? end : coveredEnd;
  }
  return { paidThrough, nextPaymentDueDate: null };
}

export function rentalCoverageFromTotals(
  contract: CoverageContract,
  rows: readonly Period[],
  paid?: Map<number, string>
) {
  return rentalPaymentCoverage(
    contract,
    rows.map((row) => ({ ...row, effectivePaidAmount: paid?.get(row.year * 100 + row.month) ?? "0" }))
  );
}
