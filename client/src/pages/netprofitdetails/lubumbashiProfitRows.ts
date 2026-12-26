import { GC_LSHI_MOVEMENT_START } from "@shared/gcLshiMovement";
import type { ErpNetPositionReconciliation } from "@shared/erpNetPositionReconciliation";
import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import type { selectExpensePeriodReport } from "../analyticslegacy/useAnalyticsLegacyWithExpenseParents";
import type { SalesProfitReconciliation } from "./SalesProfitReconciliation";
import type { salesProfitBridge } from "./erpNetPositionSalesProfitBridge";
import { netprofitdetailsText } from "@/i18n/catalog/netprofitdetails";

type SalesTotals = { totalSales: number; totalCost: number; costProfit: number };
type IndirectExpenses = ReturnType<typeof selectExpensePeriodReport>;
type Row = { label: string; value: number };
type Bridge = ReturnType<typeof salesProfitBridge>;

export function lubumbashiRows(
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
    {
      label: netprofitdetailsText("netprofitdetails.openingBalanceNetPosition"),
      value: differencePositionMoney(b.stock, -b.accounts),
    },
    {
      label: netprofitdetailsText("netprofitdetails.postedIncomeComparedWith"),
      value: differencePositionMoney(b.income, totals.totalSales),
    },
    { label: netprofitdetailsText("netprofitdetails.stockAdjustment2"), value: stockAdjustment },
    ...indirect.managementAdjustments.map(({ name, amount }) => ({
      label: netprofitdetailsText("netprofitdetails.nameAlreadyInBalances", { name }),
      value: amount,
    })),
    {
      label: netprofitdetailsText("netprofitdetails.workerAdvancesComparedWith"),
      value: differencePositionMoney(category("Worker Advances"), b.worker),
    },
    {
      label: netprofitdetailsText("netprofitdetails.rentBalancesComparedWith"),
      value: differencePositionMoney(category("Prepaid Rent") + category("Rent Payable"), b.rent),
    },
    { label: netprofitdetailsText("netprofitdetails.capitalMovements"), value: b.capital },
    { label: netprofitdetailsText("netprofitdetails.accountMigrationClearing"), value: b.transfers },
    { label: netprofitdetailsText("netprofitdetails.entriesWithoutAMatching"), value: b.missingLedger },
    { label: netprofitdetailsText("netprofitdetails.unassignedEntries"), value: b.unassigned },
    {
      label: netprofitdetailsText("netprofitdetails.inventoryControlsAndVoucher"),
      value: differencePositionMoney(b.imbalance, b.controls),
    },
  ];
}

export function managementComparison(
  bridge: Bridge & { difference: number },
  reconciliation: SalesProfitReconciliation,
  fromDate?: string
): Array<readonly [string, number]> {
  const { mixing, otherDifference, difference } = bridge;
  const management = fromDate === GC_LSHI_MOVEMENT_START;
  const rows: Array<readonly [string, number]> = [];
  if (management) rows.push([netprofitdetailsText("netprofitdetails.managementOpeningOnDec"), 0]);
  else if (reconciliation.opening != null)
    rows.push([netprofitdetailsText("netprofitdetails.netPositionAtThe"), reconciliation.opening]);
  rows.push([netprofitdetailsText("netprofitdetails.profitAfterIndirectExpenses"), bridge.operatingProfit ?? 0]);
  if (mixing) rows.push([netprofitdetailsText("netprofitdetails.stockMixingAlreadyReflected"), mixing]);
  rows.push(...bridge.bridgeRows.filter((row) => row.value !== 0).map((row) => [row.label, row.value] as const));
  rows.push([netprofitdetailsText("netprofitdetails.remainingDifference"), otherDifference ?? difference]);
  rows.push([balanceLabel(fromDate), bridge.netPosition]);
  if (management && reconciliation.opening != null)
    rows.push([netprofitdetailsText("netprofitdetails.accountingBalanceAtDec"), reconciliation.opening]);
  if (reconciliation.closing != null)
    rows.push([netprofitdetailsText("netprofitdetails.accountingNetPositionAt"), reconciliation.closing]);
  return rows;
}

export function managementDetails(
  b: NonNullable<ErpNetPositionReconciliation["lubumbashiBasis"]>,
  stockTotal: number,
  reconciliation: SalesProfitReconciliation,
  fromDate?: string
): Array<readonly [string, number]> {
  return [
    ...positionTotals(reconciliation, fromDate),
    ...(!fromDate
      ? [
          [netprofitdetailsText("netprofitdetails.openingStock"), b.stock] as const,
          [netprofitdetailsText("netprofitdetails.openingAccounts"), b.accounts] as const,
        ]
      : []),
    [
      netprofitdetailsText("netprofitdetails.stockMovementIncludingGoods"),
      differencePositionMoney(stockTotal, b.stock),
    ],
    [netprofitdetailsText("netprofitdetails.purchasesTransitAndDirect"), b.landed],
    [netprofitdetailsText("netprofitdetails.postedIncome"), b.income],
    [netprofitdetailsText("netprofitdetails.inventoryControlEntries"), -b.controls],
    [netprofitdetailsText("netprofitdetails.voucherDebitsMinusCredits"), b.imbalance],
  ];
}

export function positionTotals(
  reconciliation: SalesProfitReconciliation,
  fromDate?: string
): Array<readonly [string, number]> {
  return [
    [
      fromDate
        ? netprofitdetailsText("netprofitdetails.changeInWhatWe2")
        : netprofitdetailsText("netprofitdetails.whatWeHave2"),
      reconciliation.whatWeHave,
    ],
    [
      fromDate
        ? netprofitdetailsText("netprofitdetails.changeInWhatWe3")
        : netprofitdetailsText("netprofitdetails.whatWeOwe2"),
      reconciliation.whatWeOwe,
    ],
  ];
}
function balanceLabel(fromDate?: string) {
  if (fromDate === GC_LSHI_MOVEMENT_START) return netprofitdetailsText("netprofitdetails.managementBalance");
  return fromDate
    ? netprofitdetailsText("netprofitdetails.netPositionChange")
    : netprofitdetailsText("netprofitdetails.netPositionBalance");
}
