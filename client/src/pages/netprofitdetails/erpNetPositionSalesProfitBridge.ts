import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import type { selectExpensePeriodReport } from "../analyticslegacy/useAnalyticsLegacyWithExpenseParents";
import { type SalesProfitReconciliation } from "./SalesProfitReconciliation";
export { type SalesProfitReconciliation } from "./SalesProfitReconciliation";

import { lubumbashiRows, managementComparison, managementDetails, positionTotals } from "./lubumbashiProfitRows";
import { netprofitdetailsText } from "@/i18n/catalog/netprofitdetails";

type SalesTotals = { totalSales: number; totalCost: number; costProfit: number };
type IndirectExpenses = ReturnType<typeof selectExpensePeriodReport>;
type Row = { label: string; value: number };
type Bridge = ReturnType<typeof salesProfitBridge>;

const sum = (rows: ReadonlyArray<Row>, start: number) =>
  rows.reduce((total, { value }) => differencePositionMoney(total, -value), start);

function beiraBridge(totals: SalesTotals, reconciliation: SalesProfitReconciliation, stockTotal: number) {
  const basis = reconciliation.beiraBasis;
  if (!basis) return [];
  const stockDifference = differencePositionMoney(stockTotal, -totals.totalCost);
  return [
    { label: netprofitdetailsText("netprofitdetails.netOpeningBalances"), value: basis.opening },
    {
      label: netprofitdetailsText("netprofitdetails.purchasesReclassifiedToSupplie"),
      value: basis.supplierReclassification,
    },
    {
      label: netprofitdetailsText("netprofitdetails.stockAndPurchaseCost"),
      value: differencePositionMoney(stockDifference, basis.purchaseAndDutyCost),
    },
  ];
}

function salesBasis(report: SalesTotals, postedSales?: number): SalesTotals {
  if (postedSales == null || !Number.isFinite(postedSales)) return report;
  const totalSales = differencePositionMoney(postedSales, 0);
  return { totalSales, totalCost: report.totalCost, costProfit: differencePositionMoney(totalSales, report.totalCost) };
}

function zambiaBridge(zambia: SalesProfitReconciliation["zambiaAdjustments"]): Row[] {
  if (!zambia) return [];
  return [
    { label: netprofitdetailsText("netprofitdetails.accessCashIndirectIncome"), value: zambia.accessCash },
    { label: netprofitdetailsText("netprofitdetails.unrealizedFxGainOr"), value: zambia.unrealizedFx },
    { label: netprofitdetailsText("netprofitdetails.salesReturnsAndAllowances"), value: zambia.salesReturns ?? 0 },
  ];
}

function incomeBridge(
  totals: SalesTotals,
  reconciliation: SalesProfitReconciliation,
  exactCostInExpenses: boolean,
  zambiaRows: Row[]
): Row[] {
  const { kinshasa, jnahIncome: jnah } = reconciliation;
  if (jnah && !kinshasa)
    return [
      { label: netprofitdetailsText("netprofitdetails.accessMoneyIncome"), value: jnah.accessMoney },
      { label: netprofitdetailsText("netprofitdetails.salesReturnsAndAllowances"), value: jnah.salesReturns },
    ];
  if (!kinshasa) return zambiaRows;
  const exactCost =
    kinshasa.exactCost === undefined || exactCostInExpenses
      ? []
      : [
          {
            label: netprofitdetailsText("netprofitdetails.recordedVersusExactSales"),
            value: differencePositionMoney(totals.totalCost, kinshasa.exactCost),
          },
        ];
  return [
    {
      label: netprofitdetailsText("netprofitdetails.postedSalesComparedWith"),
      value: differencePositionMoney(kinshasa.postedSales, totals.totalSales),
    },
    { label: netprofitdetailsText("netprofitdetails.accessCashIncome"), value: kinshasa.accessCash },
    { label: netprofitdetailsText("netprofitdetails.salesReturnsAndAllowances"), value: kinshasa.salesReturns },
    ...exactCost,
  ];
}

function kinshasaRows(
  reconciliation: SalesProfitReconciliation,
  totals: SalesTotals,
  stockTotal: number,
  indirect: IndirectExpenses | undefined,
  exactCostInExpenses: boolean
): Row[] {
  const basis = reconciliation.kinshasa?.basis;
  if (!basis || !indirect) return [];
  // Mixing is shown separately in the summary. Only restore sales cost here.
  const cost = exactCostInExpenses ? totals.totalCost : (reconciliation.kinshasa?.exactCost ?? totals.totalCost);
  const stockChange = differencePositionMoney(stockTotal, basis.stock);
  const valuation = differencePositionMoney(stockChange + cost, basis.landed);
  return [
    { label: netprofitdetailsText("netprofitdetails.openingStock"), value: basis.stock },
    { label: netprofitdetailsText("netprofitdetails.openingAccountsExcludingStock"), value: basis.accounts },
    { label: netprofitdetailsText("netprofitdetails.stockMovementVersusPurchases"), value: valuation },
    { label: netprofitdetailsText("netprofitdetails.inventoryControlEntries"), value: -basis.controls },
    { label: netprofitdetailsText("netprofitdetails.voucherDebitsMinusCredits"), value: basis.imbalance },
  ];
}

function stockValue(reconciliation: SalesProfitReconciliation) {
  const stock = (reconciliation.assets ?? []).filter(({ name }) => name === "Inventory" || name === "Stock OTW");
  return sum(
    stock.map(({ name, value }) => ({ label: name, value })),
    0
  );
}

/** Stock mixing the bridge adds back: none where income adjustments already explain it. */
function stockMixing(reconciliation: SalesProfitReconciliation, indirect: IndirectExpenses | undefined) {
  if (
    (reconciliation.lubumbashi && !reconciliation.lubumbashi.basis) ||
    reconciliation.zambiaAdjustments ||
    reconciliation.jnahIncome ||
    (reconciliation.kinshasa && !reconciliation.kinshasa.basis)
  )
    return 0;
  return indirect?.stockMixing?.netExpense ?? 0;
}

function maliOpeningBasis(
  totals: SalesTotals,
  mali: SalesProfitReconciliation["mali"],
  stockTotal: number,
  mixing: number
) {
  if (mali?.ledgerBasis === undefined) return undefined;
  return differencePositionMoney(mali.ledgerBasis + stockTotal + totals.totalCost + mixing, totals.totalSales);
}

function remainingDifference(difference: number | undefined, mixing: number, rows: ReadonlyArray<Row>) {
  if (difference === undefined) return undefined;
  return rows.reduce(
    (remaining, { value }) => differencePositionMoney(remaining, value),
    differencePositionMoney(difference, mixing)
  );
}

function bridgeRowsFor(
  reconciliation: SalesProfitReconciliation,
  showIncomeRows: boolean,
  incomeRows: Row[],
  beiraRows: Row[]
): Row[] {
  if (showIncomeRows) return incomeRows;
  if (reconciliation.beiraBasis) return beiraRows;
  return [
    {
      label: netprofitdetailsText("netprofitdetails.historicalStockDifference"),
      value: reconciliation.historicalStockDifference ?? 0,
    },
    ...(reconciliation.auditedStockDifferences ?? []),
  ];
}

/** Every figure the comparison shows, from the two reports and the identified adjustments. */
export function salesProfitBridge(
  reportTotals: SalesTotals,
  indirect: IndirectExpenses | undefined,
  reconciliation: SalesProfitReconciliation,
  exactCostInExpenses: boolean
) {
  const { zambiaAdjustments } = reconciliation;
  const totals = salesBasis(reportTotals, zambiaAdjustments?.postedSales);
  const operatingProfit = indirect ? differencePositionMoney(totals.costProfit, indirect.total) : undefined;
  const netPosition = differencePositionMoney(reconciliation.whatWeHave, reconciliation.whatWeOwe);
  const difference = operatingProfit === undefined ? undefined : differencePositionMoney(netPosition, operatingProfit);
  const mixing = stockMixing(reconciliation, indirect);
  const stockTotal = stockValue(reconciliation);
  const beiraRows = beiraBridge(totals, reconciliation, stockTotal);
  const zambiaRows = zambiaBridge(zambiaAdjustments);
  const incomeRows = [
    ...lubumbashiRows(reconciliation, totals, indirect, stockTotal),
    ...incomeBridge(totals, reconciliation, exactCostInExpenses, zambiaRows),
    ...kinshasaRows(reconciliation, totals, stockTotal, indirect, exactCostInExpenses),
  ];
  const showIncomeRows = Boolean(
    reconciliation.lubumbashi || reconciliation.kinshasa || reconciliation.jnahIncome || zambiaAdjustments
  );
  const bridgeRows = bridgeRowsFor(reconciliation, showIncomeRows, incomeRows, beiraRows);
  return {
    totals,
    reportTotals,
    operatingProfit,
    netPosition,
    difference,
    mixing,
    maliBasis: maliOpeningBasis(totals, reconciliation.mali, stockTotal, mixing),
    beiraSubtotal: sum(beiraRows, 0),
    incomeRows,
    showIncomeRows,
    bridgeRows,
    otherDifference: remainingDifference(difference, mixing, bridgeRows),
    zambiaNetDeductions:
      indirect && zambiaAdjustments
        ? zambiaRows.reduce((deductions, { value }) => differencePositionMoney(deductions, value), indirect.total)
        : undefined,
  };
}

/** The rows of "How profit connects to Net Position", in display order. */
export function comparisonRows(
  bridge: Bridge & { difference: number },
  reconciliation: SalesProfitReconciliation,
  fromDate: string | undefined,
  _kinshasaAllTime: boolean
): Array<readonly [string, number]> {
  const { mali, jnahIncome: jnah, kinshasa, beiraBasis } = reconciliation;
  const { maliBasis, mixing, otherDifference, difference } = bridge;
  if (reconciliation.lubumbashi) return managementComparison(bridge, reconciliation, fromDate);
  const maliRows = () => [
    ...(maliBasis === undefined
      ? []
      : [
          [
            fromDate
              ? netprofitdetailsText("netprofitdetails.changeInOpeningAnd")
              : netprofitdetailsText("netprofitdetails.openingBalanceNetPosition"),
            maliBasis,
          ] as const,
        ]),
    [
      netprofitdetailsText("netprofitdetails.remainingDifference"),
      differencePositionMoney(difference, maliBasis ?? 0),
    ] as const,
  ];
  const incomeRows = () => [
    ...bridge.incomeRows.filter(({ value }) => value !== 0).map(({ label, value }) => [label, value] as const),
    ...(kinshasa || jnah || reconciliation.zambiaAdjustments || otherDifference
      ? [[netprofitdetailsText("netprofitdetails.remainingDifference"), otherDifference ?? 0] as const]
      : []),
  ];
  const summaryRows = (subtotal: number, periodLabel: string) => [
    ...(mixing ? [[netprofitdetailsText("netprofitdetails.stockMixingAlreadyReflected"), mixing] as const] : []),
    [fromDate ? periodLabel : netprofitdetailsText("netprofitdetails.openingBalanceNetPosition"), subtotal] as const,
    [netprofitdetailsText("netprofitdetails.remainingDifference"), otherDifference ?? 0] as const,
  ];
  const middle = mali
    ? maliRows()
    : kinshasa?.basis
      ? summaryRows(sum(bridge.bridgeRows, 0), netprofitdetailsText("netprofitdetails.otherAdjustmentsForThe"))
      : bridge.showIncomeRows
        ? incomeRows()
        : beiraBasis
          ? summaryRows(bridge.beiraSubtotal, netprofitdetailsText("netprofitdetails.changeFromOpeningBalances"))
          : [[netprofitdetailsText("netprofitdetails.differenceBetweenTheReports"), difference] as const];
  return [
    ...(reconciliation.opening === undefined
      ? []
      : [[netprofitdetailsText("netprofitdetails.netPositionAtThe"), reconciliation.opening] as const]),
    [netprofitdetailsText("netprofitdetails.profitAfterIndirectExpenses"), bridge.operatingProfit ?? 0],
    ...middle,
    [
      fromDate
        ? netprofitdetailsText("netprofitdetails.netPositionChange")
        : netprofitdetailsText("netprofitdetails.netPositionBalance"),
      bridge.netPosition,
    ],
    ...(reconciliation.closing === undefined
      ? []
      : [[netprofitdetailsText("netprofitdetails.netPositionAtThe2"), reconciliation.closing] as const]),
  ];
}

/** The amounts behind the calculation, shown in the expandable details. */
export function detailRows(
  bridge: Bridge,
  reconciliation: SalesProfitReconciliation,
  fromDate: string | undefined
): Array<readonly [string, number]> {
  const b = reconciliation.lubumbashi?.basis;
  if (b) return managementDetails(b, stockValue(reconciliation), reconciliation, fromDate);
  const { mali, beiraBasis } = reconciliation;
  const { mixing, otherDifference, showIncomeRows } = bridge;
  return [
    ...positionTotals(reconciliation, fromDate),
    ...(reconciliation.zambiaAdjustments
      ? [[netprofitdetailsText("netprofitdetails.salesReportItemTotal"), bridge.reportTotals.totalSales] as const]
      : []),
    ...(mixing === 0 || mali || beiraBasis || reconciliation.kinshasa
      ? []
      : [[netprofitdetailsText("netprofitdetails.stockMixingAlreadyReflected"), mixing] as const]),
    ...bridge.bridgeRows
      .filter(({ value }) => !mali && (!showIncomeRows || reconciliation.kinshasa?.basis) && value !== 0)
      .map(({ label, value }) => [label, value] as const),
    ...(!otherDifference || mali || showIncomeRows || beiraBasis
      ? []
      : [[netprofitdetailsText("netprofitdetails.otherAmountsStillTo"), otherDifference] as const]),
  ];
}

/** The note under the comparison, by which company's bridge applies. */
export function bridgeExplanation(reconciliation: SalesProfitReconciliation, kinshasaAllTime: boolean): string {
  if (reconciliation.lubumbashi)
    return reconciliation.lubumbashi.basis
      ? netprofitdetailsText("netprofitdetails.stockAdjustmentEqualsStock")
      : netprofitdetailsText("netprofitdetails.sourceBalancesAreUnavailable");
  if (reconciliation.mali) return netprofitdetailsText("netprofitdetails.maliUsesPostedFx");
  if (reconciliation.kinshasa)
    return !reconciliation.kinshasa.basis
      ? netprofitdetailsText("netprofitdetails.openingAndStockRecords")
      : kinshasaAllTime
        ? netprofitdetailsText("netprofitdetails.openingBalanceNetPosition2")
        : netprofitdetailsText("netprofitdetails.theSubtotalGroupsThe");
  if (reconciliation.jnahIncome) return netprofitdetailsText("netprofitdetails.accessMoneyAndSales");
  if (reconciliation.zambiaAdjustments) return netprofitdetailsText("netprofitdetails.zambiaUsesPostedSales");
  if (reconciliation.beiraBasis) return netprofitdetailsText("netprofitdetails.theSubtotalCombinesThe");
  return netprofitdetailsText("netprofitdetails.netPositionIsWhat");
}
