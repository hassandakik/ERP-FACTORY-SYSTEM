/** Preserve the existing batch behavior outside Factory Mode. Within Factory,
 * a delayed scheduler must not put several rental months in today's journal.
 * Earlier months post at their month-end; current-month rows retain the actual
 * run date. The ordinary accounting posting boundary still enforces closures.
 */
export function factoryRentPostingPeriods<T extends { year: number; month: number }>(
  rows: readonly T[],
  module: string,
  asOf: string
): Array<{ rows: T[]; voucherDate: string }> {
  if (!rows.length) return [];
  if (module !== "FACTORY") return [{ rows: [...rows], voucherDate: asOf }];
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const year = Number(row.year);
    const month = Number(row.month);
    if (!Number.isInteger(year) || year < 1000 || year > 9999 || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new Error("RENTAL_INVALID_POSTING_PERIOD");
    }
    const period = `${year}-${String(month).padStart(2, "0")}`;
    if (period > asOf.slice(0, 7)) throw new Error("RENTAL_FUTURE_POSTING_PERIOD");
    const group = groups.get(period) ?? [];
    group.push(row);
    groups.set(period, group);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, periodRows]) => {
      const [year, month] = period.split("-").map(Number);
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return {
        rows: periodRows,
        voucherDate: period === asOf.slice(0, 7) ? asOf : `${period}-${String(lastDay).padStart(2, "0")}`,
      };
    });
}
