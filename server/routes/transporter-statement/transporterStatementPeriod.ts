type PeriodRow = { date: string; runningBalance: string };

/**
 * Rows arrive in voucher-date and entry-ID order with the ledger's original
 * running balances. Both bounds are inclusive ISO calendar dates.
 */
export function windowTransporterStatement<Row extends PeriodRow>(
  statementRows: readonly Row[],
  openingBalance: string,
  { dateFrom, dateTo }: { dateFrom?: string; dateTo?: string }
) {
  let beforePeriod = openingBalance;
  let throughPeriod = openingBalance;
  const filteredRows: Row[] = [];

  for (const row of statementRows) {
    if (dateTo && row.date > dateTo) break;
    throughPeriod = row.runningBalance;
    if (dateFrom && row.date < dateFrom) {
      beforePeriod = row.runningBalance;
    } else {
      filteredRows.push(row);
    }
  }

  return {
    filteredRows,
    filteredOpeningBalance: filteredRows.length ? beforePeriod : throughPeriod,
    closingBalance: throughPeriod,
  };
}
