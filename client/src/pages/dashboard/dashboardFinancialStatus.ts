type FinancialStatus = "loading" | "ready" | "unavailable";

export function getDashboardFinancialStatus({
  profitLoading,
  profitError,
  hasProfitData,
  gcRequired,
  gcPending,
  gcAmount,
}: {
  profitLoading: boolean;
  profitError: boolean;
  hasProfitData: boolean;
  gcRequired: boolean;
  gcPending: boolean;
  gcAmount: number | null | undefined;
}): { incomeStatus: FinancialStatus; netPositionStatus: FinancialStatus } {
  const incomeStatus: FinancialStatus = profitError
    ? "unavailable"
    : profitLoading
      ? "loading"
      : hasProfitData
        ? "ready"
        : "unavailable";

  // The movement request may finish before the main financial report.
  // Never infer a movement failure from a not-yet-computed adjustment.
  const netPositionStatus: FinancialStatus = incomeStatus !== "ready" || !gcRequired
    ? incomeStatus
    : gcPending
      ? "loading"
      : gcAmount != null && Number.isFinite(gcAmount)
        ? "ready"
        : "unavailable";

  return { incomeStatus, netPositionStatus };
}
