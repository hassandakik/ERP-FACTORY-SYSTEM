import { GC_LSHI_MOVEMENT_START } from "@shared/gcLshiMovement";
/**
 * The arithmetic behind the ERP Net Position sales-profit comparison: how
 * Sales Report cost profit, Analytics indirect expenses and the company's
 * identified adjustments bridge to the Net Position balance or movement.
 * Pure functions over the two reports, so the card only fetches and renders.
 */
import type { ErpNetPositionReconciliation } from "@shared/erpNetPositionReconciliation";
import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import type { selectExpensePeriodReport } from "../analyticslegacy/useAnalyticsLegacyWithExpenseParents";

export type SalesProfitReconciliation = {
  whatWeHave: number;
  whatWeOwe: number;
  opening?: number;
  closing?: number;
  historicalStockDifference?: number;
  lubumbashi?: { basis?: ErpNetPositionReconciliation["lubumbashiBasis"] };
  kinshasa?: {
    basis?: ErpNetPositionReconciliation["kinshasaBasis"];
    accessCash: number;
    salesReturns: number;
    postedSales: number;
    exactCost?: number;
  };
  jnahIncome?: { accessMoney: number; salesReturns: number };
  mali?: { ledgerBasis?: number };
  zambiaAdjustments?: { accessCash: number; unrealizedFx: number; postedSales?: number };
  assets?: ReadonlyArray<{ name: string; value: number }>;
  liabilities?: ReadonlyArray<{ name: string; value: number }>;
  beiraBasis?: { opening: number; purchaseAndDutyCost: number; supplierReclassification: number };
  auditedStockDifferences?: ReadonlyArray<{ label: string; value: number }>;
};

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
    { label: "Net opening balances", value: basis.opening },
    { label: "Purchases reclassified to supplier clearing", value: basis.supplierReclassification },
    {
      label: "Stock and purchase-cost difference",
      value: differencePositionMoney(stockDifference, basis.purchaseAndDutyCost),
    },
  ];
}

function zambiaBridge(totals: SalesTotals, zambia: SalesProfitReconciliation["zambiaAdjustments"]): Row[] {
  if (!zambia) return [];
  const posted =
    zambia.postedSales === undefined
      ? []
      : [
          {
            label: "Posted sales compared with Sales Report",
            value: differencePositionMoney(zambia.postedSales, totals.totalSales),
          },
        ];
  return [
    { label: "Access Cash (indirect income)", value: zambia.accessCash },
    { label: "Unrealized FX gain or loss", value: zambia.unrealizedFx },
    ...posted,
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
      { label: "Access Money income", value: jnah.accessMoney },
      { label: "Sales returns and allowances", value: jnah.salesReturns },
    ];
  if (!kinshasa) return zambiaRows;
  const exactCost =
    kinshasa.exactCost === undefined || exactCostInExpenses
      ? []
      : [
          {
            label: "Recorded versus exact sales cost",
            value: differencePositionMoney(totals.totalCost, kinshasa.exactCost),
          },
        ];
  return [
    {
      label: "Posted sales compared with Sales Report",
      value: differencePositionMoney(kinshasa.postedSales, totals.totalSales),
    },
    { label: "Access Cash income", value: kinshasa.accessCash },
    { label: "Sales returns and allowances", value: kinshasa.salesReturns },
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
    { label: "Opening stock", value: basis.stock },
    { label: "Opening accounts excluding stock", value: basis.accounts },
    { label: "Stock movement versus purchases and transit", value: valuation },
    { label: "Inventory control entries", value: -basis.controls },
    { label: "Voucher debits minus credits", value: basis.imbalance },
  ];
}

function stockValue(reconciliation: SalesProfitReconciliation) {
  const stock = (reconciliation.assets ?? []).filter(({ name }) => name === "Inventory" || name === "Stock OTW");
  return sum(
    stock.map(({ name, value }) => ({ label: name, value })),
    0
  );
}

function lubumbashiRows(
  report: SalesProfitReconciliation,
  totals: SalesTotals,
  indirect: IndirectExpenses | undefined,
  stock: number
): Row[] {
  const b = report.lubumbashi?.basis;
  if (!b || !indirect) return [];
  const category = (name: string) =>
    differencePositionMoney(
      report.assets?.find((row) => row.name === name)?.value ?? 0,
      report.liabilities?.find((row) => row.name === name)?.value ?? 0
    );
  // Stock includes transit. Restore the cost already deducted by Sales Report,
  // then remove capitalized purchases once. No use of the target Net Position.
  const movement = differencePositionMoney(stock, b.stock);
  const stockAdjustment = differencePositionMoney(differencePositionMoney(movement, -totals.totalCost), b.landed);
  return [
    { label: "Opening Balance Net Position", value: differencePositionMoney(b.stock, -b.accounts) },
    { label: "Posted income compared with sales", value: differencePositionMoney(b.income, totals.totalSales) },
    { label: "Stock adjustment", value: stockAdjustment },
    ...indirect.managementAdjustments.map(({ name, amount }) => ({
      label: name + " already in balances",
      value: amount,
    })),
    {
      label: "Worker advances compared with postings",
      value: differencePositionMoney(category("Worker Advances"), b.worker),
    },
    {
      label: "Rent balances compared with postings",
      value: differencePositionMoney(category("Prepaid Rent") + category("Rent Payable"), b.rent),
    },
    { label: "Capital movements", value: b.capital },
    { label: "Account migration clearing", value: b.transfers },
    { label: "GC movement excluded before Dec 9", value: b.excludedGc },
    { label: "Entries without a matching company ledger", value: b.missingLedger },
    { label: "Unassigned entries", value: b.unassigned },
    { label: "Inventory controls and voucher imbalance", value: differencePositionMoney(b.imbalance, b.controls) },
  ];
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
    { label: "Historical stock difference", value: reconciliation.historicalStockDifference ?? 0 },
    ...(reconciliation.auditedStockDifferences ?? []),
  ];
}

/** Every figure the comparison shows, from the two reports and the identified adjustments. */
export function salesProfitBridge(
  totals: SalesTotals,
  indirect: IndirectExpenses | undefined,
  reconciliation: SalesProfitReconciliation,
  exactCostInExpenses: boolean
) {
  const { zambiaAdjustments } = reconciliation;
  const operatingProfit = indirect ? differencePositionMoney(totals.costProfit, indirect.total) : undefined;
  const netPosition = differencePositionMoney(reconciliation.whatWeHave, reconciliation.whatWeOwe);
  const difference = operatingProfit === undefined ? undefined : differencePositionMoney(netPosition, operatingProfit);
  const mixing = stockMixing(reconciliation, indirect);
  const stockTotal = stockValue(reconciliation);
  const beiraRows = beiraBridge(totals, reconciliation, stockTotal);
  const zambiaRows = zambiaBridge(totals, zambiaAdjustments);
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
          [fromDate ? "Change in opening and historical balances" : "Opening Balance Net Position", maliBasis] as const,
        ]),
    ["Remaining difference", differencePositionMoney(difference, maliBasis ?? 0)] as const,
  ];
  const incomeRows = () => [
    ...bridge.incomeRows.filter(({ value }) => value !== 0).map(({ label, value }) => [label, value] as const),
    ...(kinshasa || jnah || otherDifference ? [["Remaining difference", otherDifference ?? 0] as const] : []),
  ];
  const summaryRows = (subtotal: number, periodLabel: string) => [
    ...(mixing ? [["Stock mixing already reflected in inventory", mixing] as const] : []),
    [fromDate ? periodLabel : "Opening Balance Net Position", subtotal] as const,
    ["Remaining difference", otherDifference ?? 0] as const,
  ];
  const middle = mali
    ? maliRows()
    : kinshasa?.basis
      ? summaryRows(sum(bridge.bridgeRows, 0), "Other adjustments for the period")
      : bridge.showIncomeRows
        ? incomeRows()
        : beiraBasis
          ? summaryRows(bridge.beiraSubtotal, "Change from opening balances, clearing and stock valuation")
          : [["Difference between the reports", difference] as const];
  return [
    ...(reconciliation.opening === undefined ? [] : [["Net Position at the start", reconciliation.opening] as const]),
    ["Profit after indirect expenses", bridge.operatingProfit ?? 0],
    ...middle,
    [fromDate ? "Net Position change" : "Net Position balance", bridge.netPosition],
    ...(reconciliation.closing === undefined ? [] : [["Net Position at the end", reconciliation.closing] as const]),
  ];
}

/** The amounts behind the calculation, shown in the expandable details. */
export function detailRows(
  bridge: Bridge,
  reconciliation: SalesProfitReconciliation,
  fromDate: string | undefined
): Array<readonly [string, number]> {
  const b = reconciliation.lubumbashi?.basis;
  if (b) return managementDetails(b, reconciliation, fromDate);
  const { mali, beiraBasis } = reconciliation;
  const { mixing, otherDifference, showIncomeRows } = bridge;
  return [
    ...positionTotals(reconciliation, fromDate),
    ...(mixing === 0 || mali || beiraBasis || reconciliation.kinshasa
      ? []
      : [["Stock mixing already reflected in inventory", mixing] as const]),
    ...bridge.bridgeRows
      .filter(({ value }) => !mali && (!showIncomeRows || reconciliation.kinshasa?.basis) && value !== 0)
      .map(({ label, value }) => [label, value] as const),
    ...(!otherDifference || mali || showIncomeRows || beiraBasis
      ? []
      : [["Other amounts still to break down", otherDifference] as const]),
  ];
}

/** The note under the comparison, by which company's bridge applies. */
export function bridgeExplanation(reconciliation: SalesProfitReconciliation, kinshasaAllTime: boolean): string {
  if (reconciliation.lubumbashi)
    return reconciliation.lubumbashi.basis
      ? "Stock adjustment equals stock movement plus cost of sales minus purchases, transit and direct costs. GC from December 9 is already included under Intercompany."
      : "Source balances are unavailable. The difference is unresolved.";
  if (reconciliation.mali)
    return "Mali uses posted FX in indirect expenses. Opening Balance Net Position groups opening accounts, purchase clearing, historical stock and voucher differences, sales returns and rounding.";
  if (reconciliation.kinshasa)
    return !reconciliation.kinshasa.basis
      ? "Opening and stock records are unavailable. The remaining difference is unresolved."
      : kinshasaAllTime
        ? "Opening Balance Net Position is a subtotal of opening balances, sales and income adjustments, stock movements and voucher differences. Expand below to see each amount."
        : "The subtotal groups the adjustments for the selected dates. Expand below to see each amount.";
  if (reconciliation.jnahIncome)
    return "Access Money and sales returns are posted to income. Stock mixing and management adjustments shown in Indirect Expenses are already included in the expense total.";
  if (reconciliation.zambiaAdjustments)
    return "Net Position is what we have minus what we owe. Access Cash and the exchange-rate change explain how profit moves toward that balance.";
  if (reconciliation.beiraBasis)
    return "The subtotal combines the original opening balances, purchases later moved to supplier clearing, and stock valuation. Expand below to see each amount.";
  return "Net Position is what we have minus what we owe. The difference above is calculated from the two reports. It does not create a ledger entry.";
}

function managementComparison(
  bridge: Bridge & { difference: number },
  reconciliation: SalesProfitReconciliation,
  fromDate?: string
): Array<readonly [string, number]> {
  const { mixing, otherDifference, difference } = bridge;
  const management = fromDate === GC_LSHI_MOVEMENT_START;
  const rows: Array<readonly [string, number]> = [];
  if (management) rows.push(["Management opening on Dec 9, 2026", 0]);
  else if (reconciliation.opening != null) rows.push(["Net Position at the start", reconciliation.opening]);
  rows.push(["Profit after indirect expenses", bridge.operatingProfit ?? 0]);
  if (mixing) rows.push(["Stock mixing already reflected in inventory", mixing]);
  rows.push(...bridge.bridgeRows.filter((row) => row.value !== 0).map((row) => [row.label, row.value] as const));
  rows.push(["Remaining difference", otherDifference ?? difference]);
  rows.push([balanceLabel(fromDate), bridge.netPosition]);
  if (management && reconciliation.opening != null)
    rows.push(["Accounting balance at Dec 8 close", reconciliation.opening]);
  if (reconciliation.closing != null) rows.push(["Accounting Net Position at the end", reconciliation.closing]);
  return rows;
}

function managementDetails(
  b: NonNullable<ErpNetPositionReconciliation["lubumbashiBasis"]>,
  reconciliation: SalesProfitReconciliation,
  fromDate?: string
): Array<readonly [string, number]> {
  return [
    [fromDate ? "Change in what we have" : "What we have", reconciliation.whatWeHave],
    [fromDate ? "Change in what we owe" : "What we owe", reconciliation.whatWeOwe],
    ...(!fromDate ? [["Opening stock", b.stock] as const, ["Opening accounts", b.accounts] as const] : []),
    ["Stock movement including goods in transit", differencePositionMoney(stockValue(reconciliation), b.stock)],
    ["Purchases, transit and direct costs", b.landed],
    ["Posted income", b.income],
    ["Inventory control entries", -b.controls],
    ["Voucher debits minus credits", b.imbalance],
  ];
}

function positionTotals(
  reconciliation: SalesProfitReconciliation,
  fromDate?: string
): Array<readonly [string, number]> {
  return [
    [fromDate ? "Change in what we have" : "What we have", reconciliation.whatWeHave],
    [fromDate ? "Change in what we owe" : "What we owe", reconciliation.whatWeOwe],
  ];
}
function balanceLabel(fromDate?: string) {
  if (fromDate === GC_LSHI_MOVEMENT_START) return "Management balance";
  return fromDate ? "Net Position change" : "Net Position balance";
}
