import { GC_LSHI_MOVEMENT_START } from "@shared/gcLshiMovement";
import type { ErpNetPositionReconciliation } from "@shared/erpNetPositionReconciliation";
import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import type { selectExpensePeriodReport } from "../analyticslegacy/useAnalyticsLegacyWithExpenseParents";
import type { SalesProfitReconciliation } from "./SalesProfitReconciliation";
import type { salesProfitBridge } from "./erpNetPositionSalesProfitBridge";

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

export function managementComparison(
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

export function managementDetails(
  b: NonNullable<ErpNetPositionReconciliation["lubumbashiBasis"]>,
  stockTotal: number,
  reconciliation: SalesProfitReconciliation,
  fromDate?: string
): Array<readonly [string, number]> {
  return [
    ...positionTotals(reconciliation, fromDate),
    ...(!fromDate ? [["Opening stock", b.stock] as const, ["Opening accounts", b.accounts] as const] : []),
    ["Stock movement including goods in transit", differencePositionMoney(stockTotal, b.stock)],
    ["Purchases, transit and direct costs", b.landed],
    ["Posted income", b.income],
    ["Inventory control entries", -b.controls],
    ["Voucher debits minus credits", b.imbalance],
  ];
}

export function positionTotals(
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
