import { Card, CardContent } from "@/components/ui/card";
import { calculateErpOperatingBridge } from "@shared/erpNetPositionReconciliation";
import type { NetProfitData } from "./NetProfitDetailsTypes";
import { ErpOperatingReconciliationNotes } from "./ErpOperatingReconciliationNotes";

export function ErpOperatingReconciliation({
  data,
  formatAmount,
}: {
  data: NetProfitData;
  formatAmount: (amount: number | string | null | undefined) => string;
}) {
  const source = data.erpReconciliation;
  if (!source) return null;
  const bridge = calculateErpOperatingBridge(source, data);
  const mixing = source.stockMixingAdjustment;
  const settlement =
    data.expenses.accounts.find((account) => account.code === "SUPPLIER_SETTLEMENT_VARIANCE")?.value ?? 0;
  const rows: Array<{ label: string; value: number; emphasis?: boolean }> = [
    ...(source.periodicInventory
      ? [
          { label: "Cost Profit", value: bridge.costProfit },
          { label: "Operating Expenses", value: -(data.expensesTotal - settlement) },
          ...(settlement !== 0 ? [{ label: "Supplier Settlement / Invoice Variance", value: -settlement }] : []),
          ...(bridge.capitalizedReceiptCharges !== 0
            ? [{ label: "Import Charges Included in Inventory", value: bridge.capitalizedReceiptCharges }]
            : []),
          { label: "Operating Result", value: bridge.operatingResult, emphasis: true },
        ]
      : []),
    { label: "Stock Mixing Adjustment", value: mixing, emphasis: true },
    ...(source.periodicInventory
      ? [
          { label: "Other Income / Returns", value: bridge.otherIncome },
          ...(bridge.containerCostCorrectionEffect !== 0
            ? [{ label: "Dated Container Cost Corrections", value: bridge.containerCostCorrectionEffect }]
            : []),
          ...(bridge.advanceDeductionEffect !== 0
            ? [{ label: "Salary Advances Recovered Through Deductions", value: bridge.advanceDeductionEffect }]
            : []),
          ...(bridge.salesCostBasisDifference !== 0
            ? [{ label: "Recorded vs Exact Sales Cost", value: bridge.salesCostBasisDifference }]
            : []),
          ...(bridge.receiptValuationDifference !== 0
            ? [{ label: "Linked Receipt Valuation Difference", value: bridge.receiptValuationDifference }]
            : []),
          ...(bridge.inventoryExclusionEffect !== 0
            ? [{ label: "Excluded Inventory Value Effect", value: bridge.inventoryExclusionEffect }]
            : []),
          ...(source.inventoryCostBasisDifference != null
            ? [{ label: "Inventory Cost-Basis Difference", value: source.inventoryCostBasisDifference }]
            : []),
          ...(source.unpostedSupplierOpeningDifference != null
            ? [{ label: "Supplier Settlement Difference (unposted)", value: source.unpostedSupplierOpeningDifference }]
            : []),
          { label: "Unexplained / Other Balance-Sheet Movements", value: bridge.otherBalanceSheetMovements },
          { label: "Net Position", value: data.netPosition, emphasis: true },
        ]
      : []),
  ];
  return (
    <Card data-testid="erp-operating-reconciliation">
      <CardContent className="p-4 space-y-2">
        <h3 className="text-sm font-semibold">Net Position Reconciliation</h3>
        <div className="divide-y text-sm">
          {rows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3 py-2">
              <span className={row.emphasis ? "font-semibold" : "text-muted-foreground"}>{row.label}</span>
              <span
                className={`font-mono tabular-nums ${row.emphasis ? "font-semibold" : ""} ${row.value < 0 ? "text-destructive" : ""}`}
              >
                {formatAmount(row.value)}
              </span>
            </div>
          ))}
        </div>
        <ErpOperatingReconciliationNotes source={source} bridge={bridge} formatAmount={formatAmount} />
      </CardContent>
    </Card>
  );
}
