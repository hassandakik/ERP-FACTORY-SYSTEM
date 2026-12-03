/** One period of the professional financial statements package (GET /api/accounting/statements/professional). */
const line = (kind: string, id: number, code: string | null, name: string, amountUsd: string, over = {}) => ({
  kind,
  id,
  code,
  name,
  accountType: null,
  category: "x",
  amountUsd,
  openingSideAssumed: false,
  currentSourceIsMutable: false,
  ...over,
});
const section = (lines: ReturnType<typeof line>[], totalUsd: string) => ({ lines, totalUsd });

export function period(
  fromDate: string,
  asOfDate: string,
  scale: number,
  controls: { blockers?: string[]; warnings?: string[] } = {}
) {
  const usd = (v: number) => (v * scale).toFixed(2);
  return {
    fromDate,
    asOfDate,
    currency: "USD",
    financialPosition: {
      assets: section(
        [line("ledger", 1, "1001", "Cash", usd(400)), line("customer", 7, null, "Diallo Trading", usd(600))],
        usd(1000)
      ),
      liabilities: section([line("supplier", 4, null, "Kano Mills", usd(300), { openingSideAssumed: true })], usd(300)),
      equity: section([line("ledger", 30, "3001", "Capital", usd(500))], usd(500)),
      unclassified: section([], "0.00"),
      unclosedEarningsUsd: usd(200),
      totalEquityIncludingEarningsUsd: usd(700),
      reportedBalanceSheetDifferenceUsd: "0.00",
      assetsMinusLiabilitiesAndEquityUsd: "0.00",
      balanced: true,
    },
    profitAndLoss: {
      revenue: section([line("ledger", 40, "4001", "Sales", usd(900))], usd(900)),
      otherIncome: section([], "0.00"),
      costOfSales: section([line("ledger", 50, "5001", "Cost of goods sold", usd(600))], usd(600)),
      operatingExpenses: section([line("ledger", 60, "6001", "Rent", usd(100))], usd(100)),
      grossProfitUsd: usd(300),
      operatingResultUsd: usd(200),
      periodNetResultUsd: usd(200),
    },
    changesInEquity: {
      openingTotalEquityUsd: usd(500),
      periodResultUsd: usd(200),
      otherBookedEquityMovementsUsd: "0.00",
      closingTotalEquityUsd: usd(700),
      differenceUsd: "0.00",
      otherMovementsRequireReview: false,
    },
    cashFlow: {
      operatingUsd: usd(150),
      investingUsd: "0.00",
      financingUsd: usd(50),
      unclassifiedUsd: "0.00",
      recognizedCashMovementUsd: usd(200),
      actualCashMovementUsd: usd(200),
      cashFlowClassificationDifferenceUsd: "0.00",
      openingCashUsd: usd(200),
      closingCashUsd: usd(400),
      sourceVoucherCount: 2,
      sampleTruncated: false,
      sourceSample: [
        {
          voucherId: 11,
          voucherNumber: "RV-0011",
          bookedOn: "2026-11-05",
          changeUsd: usd(150),
          classification: "operating",
        },
      ],
    },
    controls: {
      trialBalanceDifferenceUsd: "0.00",
      trialBalanceBalanced: true,
      assumedOpeningSides: 1,
      unknownAccounts: 0,
      unknownAbsAmountUsd: "0.00",
      recognizedCashAndSourceAgree: true,
      certified: false as const,
      blockers: controls.blockers ?? [],
      warnings: controls.warnings ?? [],
    },
  };
}

const fx = {
  ready: true,
  legacyCompatibilityMode: false,
  unresolvedEntryCount: 0,
  unresolvedVoucherCount: 0,
  unresolvedLedgerOpeningCount: 0,
  unresolvedBankOpeningCount: 0,
  unresolvedCustomerOpeningCount: 0,
  unresolvedSupplierOpeningCount: 0,
  certified: false as const,
  caveat: "Historical FX rates are posted rates.",
};

export const PACKAGE = {
  companyId: 1,
  fromDate: "2026-01-01",
  asOfDate: "2026-11-30",
  currency: "USD" as const,
  current: period("2026-01-01", "2026-11-30", 1, {
    blockers: ["Opening balances not reviewed"],
    warnings: ["1 opening side assumed"],
  }),
  comparison: period("2025-02-01", "2025-12-31", 0.5),
  comparisonPeriod: { fromDate: "2025-02-01", asOfDate: "2025-12-31" },
  reportStatus: "PROVISIONAL_NOT_CERTIFIED" as const,
  historicalFx: fx,
  comparisonHistoricalFx: fx,
  disclosure: { "Basis of preparation": "USD posted historical base." },
};
