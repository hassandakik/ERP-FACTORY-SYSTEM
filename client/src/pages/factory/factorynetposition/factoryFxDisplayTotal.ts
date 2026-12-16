type ReportAmount = { value: number; fxWalletCurrentUsd?: number };

/** Current-value preview only. The additive report rows retain their book values. */
export function factoryFxDisplayTotal(rows: readonly ReportAmount[]): number | undefined {
  if (!rows.some((row) => Number.isFinite(row.fxWalletCurrentUsd))) return undefined;
  const book = rows.reduce((sum, row) => sum + row.value, 0);
  const current = rows.reduce(
    (sum, row) =>
      sum +
      (row.fxWalletCurrentUsd !== undefined && Number.isFinite(row.fxWalletCurrentUsd)
        ? row.fxWalletCurrentUsd
        : row.value),
    0
  );
  return Math.round(book * 100) === Math.round(current * 100) ? undefined : current;
}
