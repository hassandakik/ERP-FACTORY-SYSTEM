import { Card, CardContent } from "@/components/ui/card";
import { calculateErpOperatingBridge, type ErpNetPositionReconciliation } from "@shared/erpNetPositionReconciliation";
import type { NetProfitData } from "./NetProfitDetailsTypes";
import { ErpOperatingReconciliationNotes } from "./ErpOperatingReconciliationNotes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog, netprofitdetailsText } from "@/i18n/catalog/netprofitdetails";

export function ErpOperatingReconciliation({
  data,
  formatAmount,
}: {
  data: NetProfitData;
  formatAmount: (amount: number | string | null | undefined) => string;
}) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  const source = data.erpReconciliation;
  if (!source) return null;
  const bridge = calculateErpOperatingBridge(source, data);
  const stockAdjustment =
    Math.round(
      (source.stockMixingAdjustment + (source.periodicInventory ? (source.inventoryCostBasisDifference ?? 0) : 0)) * 100
    ) / 100;
  const settlement =
    data.expenses.accounts.find((account) => account.code === "SUPPLIER_SETTLEMENT_VARIANCE")?.value ?? 0;
  const rows: Array<{ label: string; value: number; emphasis?: boolean }> = [
    ...(source.periodicInventory
      ? [
          { label: t("netprofitdetails.costProfit"), value: bridge.costProfit },
          { label: t("netprofitdetails.operatingExpenses"), value: -(data.expensesTotal - settlement) },
          ...(settlement !== 0
            ? [{ label: t("netprofitdetails.supplierSettlementInvoiceVaria"), value: -settlement }]
            : []),
          ...(bridge.capitalizedReceiptCharges !== 0
            ? [{ label: t("netprofitdetails.importChargesIncludedIn"), value: bridge.capitalizedReceiptCharges }]
            : []),
          { label: t("netprofitdetails.operatingResult"), value: bridge.operatingResult, emphasis: true },
        ]
      : []),
    { label: t("netprofitdetails.stockAdjustment"), value: stockAdjustment, emphasis: true },
    ...(source.periodicInventory
      ? [
          { label: t("netprofitdetails.otherIncomeReturns"), value: bridge.otherIncome },
          ...costCorrectionRows(bridge),
          ...(bridge.advanceDeductionEffect !== 0
            ? [{ label: t("netprofitdetails.salaryAdvancesRecoveredThrough"), value: bridge.advanceDeductionEffect }]
            : []),
          ...(bridge.salesCostBasisDifference !== 0
            ? [{ label: t("netprofitdetails.recordedVsExactSales"), value: bridge.salesCostBasisDifference }]
            : []),
          ...(bridge.receiptValuationDifference !== 0
            ? [
                {
                  label: t("netprofitdetails.linkedReceiptValuationDifferen"),
                  value: bridge.receiptValuationDifference,
                },
              ]
            : []),
          ...(bridge.inventoryExclusionEffect !== 0
            ? [{ label: t("netprofitdetails.excludedInventoryValueEffect"), value: bridge.inventoryExclusionEffect }]
            : []),
          ...(source.unpostedSupplierOpeningDifference != null
            ? [
                {
                  label: t("netprofitdetails.supplierSettlementDifferenceUn"),
                  value: source.unpostedSupplierOpeningDifference,
                },
              ]
            : []),
          { label: t("netprofitdetails.unexplainedOtherBalanceSheet"), value: bridge.otherBalanceSheetMovements },
          { label: t("netprofitdetails.netPosition"), value: data.netPosition, emphasis: true },
        ]
      : []),
  ];
  return (
    <Card data-testid="erp-operating-reconciliation">
      <NetPositionReconciliationSection rows={rows} formatAmount={formatAmount} source={source} bridge={bridge} />
    </Card>
  );
}

function costCorrectionRows(bridge: {
  costProfit: number;
  operatingResult: number;
  capitalizedReceiptCharges: number;
  containerCostCorrectionEffect: number;
  advanceDeductionEffect: number;
  salesCostBasisDifference: number;
  receiptValuationDifference: number;
  inventoryExclusionEffect: number;
  otherIncome: number;
  otherBalanceSheetMovements: number;
  mixingPostingDifference: number;
}) {
  return bridge.containerCostCorrectionEffect !== 0
    ? [
        {
          label: netprofitdetailsText("netprofitdetails.datedContainerCostCorrections"),
          value: bridge.containerCostCorrectionEffect,
        },
      ]
    : [];
}

function NetPositionReconciliationSection({
  rows,
  formatAmount,
  source,
  bridge,
}: {
  rows: { label: string; value: number; emphasis?: boolean }[];
  formatAmount: (amount: number | string | null | undefined) => string;
  source: ErpNetPositionReconciliation;
  bridge: ReturnType<typeof calculateErpOperatingBridge>;
}) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <CardContent className="p-4 space-y-2">
      <h3 className="text-sm font-semibold">{t("netprofitdetails.netPositionReconciliation")}</h3>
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
  );
}
