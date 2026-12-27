// Week grouping and balance roll-forward shared by the weekly report builders.
import { defined } from "@shared/defined";

type CategoryKey = number | "uncategorized";
type CategoryAmounts = Map<CategoryKey, number>;

/** Dates grouped by week key, each week's dates sorted. */
export function groupDatesByWeek(allDates: Set<string>, weekKey: (date: string) => string): Map<string, string[]> {
  const weekMap = new Map<string, string[]>();
  for (const d of allDates) {
    const wk = weekKey(d);
    const dates = weekMap.get(wk);
    if (dates) dates.push(d);
    else weekMap.set(wk, [d]);
  }
  for (const dates of weekMap.values()) dates.sort();
  return weekMap;
}

/** Category totals of the given dates' per-day maps. */
function sumDays(dates: string[], byDate: Map<string, CategoryAmounts>): CategoryAmounts {
  const sum: CategoryAmounts = new Map();
  for (const d of dates) for (const [ck, kg] of byDate.get(d) || new Map()) sum.set(ck, (sum.get(ck) || 0) + kg);
  return sum;
}

/** Category totals across every week's map. */
function sumWeeks(byWeek: Map<string, CategoryAmounts>): CategoryAmounts {
  const tot: CategoryAmounts = new Map();
  for (const m of byWeek.values()) for (const [ck, v] of m) tot.set(ck, (tot.get(ck) || 0) + v);
  return tot;
}

/** Per-week consumption and stock-in by category, plus their period totals. */
export function aggregateWeeks(
  sortedWks: string[],
  weekMap: Map<string, string[]>,
  consByDate: Map<string, CategoryAmounts>,
  stockInByDate: Map<string, CategoryAmounts>
) {
  const weekCons = new Map<string, CategoryAmounts>();
  const weekSI = new Map<string, CategoryAmounts>();
  for (const wk of sortedWks) {
    const dates = defined(weekMap.get(wk), "week dates");
    weekCons.set(wk, sumDays(dates, consByDate));
    weekSI.set(wk, sumDays(dates, stockInByDate));
  }
  return { weekCons, weekSI, totSI: sumWeeks(weekSI), totC: sumWeeks(weekCons) };
}

/**
 * Opening balance of every week, rolled forward from the first week's opening:
 * each week closes at opening + stock-in − consumption and the next opens there.
 */
export function rollWeeklyOpeningBalances(input: {
  sortedWks: string[];
  allCKs: CategoryKey[];
  firstOpen: CategoryAmounts;
  weekSI: Map<string, CategoryAmounts>;
  weekCons: Map<string, CategoryAmounts>;
}): Map<string, CategoryAmounts> {
  const { sortedWks, allCKs, firstOpen, weekSI, weekCons } = input;
  const openBals = new Map<string, CategoryAmounts>();
  if (sortedWks.length > 0) openBals.set(sortedWks[0], firstOpen);
  for (let i = 0; i < sortedWks.length; i++) {
    const wk = sortedWks[i];
    const op = defined(openBals.get(wk), "week opening balances");
    const cl: CategoryAmounts = new Map();
    for (const ck of allCKs)
      cl.set(
        ck,
        (op.get(ck) || 0) +
          (defined(weekSI.get(wk), "week stock-in").get(ck) || 0) -
          (defined(weekCons.get(wk), "week consumption").get(ck) || 0)
      );
    if (i < sortedWks.length - 1) openBals.set(sortedWks[i + 1], cl);
  }
  return openBals;
}

/** The seven dates (YYYY-MM-DD) starting at the given Monday. */
export function weekDaysFrom(monDate: string): string[] {
  const monD = new Date(monDate + "T00:00:00");
  const days: string[] = [];
  for (let di = 0; di < 7; di++) {
    const d = new Date(monD);
    d.setUTCDate(monD.getUTCDate() + di);
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

/** The per-category map for one date, created on first use. */
export function dayAmounts(byDate: Map<string, CategoryAmounts>, date: string): CategoryAmounts {
  let dm = byDate.get(date);
  if (!dm) {
    dm = new Map();
    byDate.set(date, dm);
  }
  return dm;
}
