/**
 * Adds up one amount per row for a total bar. Accepts API decimal strings; a blank or unreadable
 * amount counts as nothing. Rounded to six decimals, so 0.1 + 0.2 shows as 0.3.
 */
export function sumRows<Row>(rows: readonly Row[], read: (row: Row) => number | string | null | undefined): number {
  const total = rows.reduce((sum, row) => {
    const amount = Number(read(row) ?? 0);
    return Number.isFinite(amount) ? sum + amount : sum;
  }, 0);
  return Math.round(total * 1e6) / 1e6;
}

/** `sumRows` for a list that can mix currencies: one total per currency, in the order they appear. */
export function sumRowsByCurrency<Row>(
  rows: readonly Row[],
  read: (row: Row) => number | string | null | undefined,
  currencyOf: (row: Row) => string
): { currency: string; total: number }[] {
  const currencies = [...new Set(rows.map(currencyOf))];
  return currencies.map((currency) => ({
    currency,
    total: sumRows(
      rows.filter((row) => currencyOf(row) === currency),
      read
    ),
  }));
}
