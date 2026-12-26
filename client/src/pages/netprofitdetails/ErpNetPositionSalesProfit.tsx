import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import { Card, CardContent } from "@/components/ui/card";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import {
  bridgeExplanation,
  comparisonRows,
  detailRows,
  salesProfitBridge,
  type SalesProfitReconciliation,
} from "./erpNetPositionSalesProfitBridge";
import { useErpNetPositionSalesProfitReports } from "./useErpNetPositionSalesProfitReports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  netprofitdetailsCatalog,
  NetprofitdetailsMessage,
  netprofitdetailsText,
} from "@/i18n/catalog/netprofitdetails";

type Props = {
  companyId: number;
  fromDate?: string;
  toDate?: string;
  reconciliation?: SalesProfitReconciliation;
};

/** The headline rows: sales, cost, profit, then indirect expenses and any FX already inside them. */
function summaryRows(
  basis: { totalSales: number; costProfit: number },
  totalCost: number,
  indirect: ReturnType<typeof useErpNetPositionSalesProfitReports>["indirect"],
  reconciliation?: SalesProfitReconciliation
) {
  const rows: Array<[string, number]> = [
    [
      reconciliation?.zambiaAdjustments?.postedSales != null
        ? netprofitdetailsText("netprofitdetails.postedSales")
        : netprofitdetailsText("netprofitdetails.sales"),
      basis.totalSales,
    ],
    [netprofitdetailsText("netprofitdetails.costOfSales"), totalCost],
    [netprofitdetailsText("netprofitdetails.costProfit"), basis.costProfit],
  ];
  if (indirect) rows.push([netprofitdetailsText("netprofitdetails.indirectExpenses"), indirect.total]);

  const mali = reconciliation?.mali;
  if (mali && indirect) {
    const postedFx = indirect.accounts.find((account) => account.code === "FX-REVALUATION")?.balance ?? 0;
    rows.push([
      postedFx < 0
        ? netprofitdetailsText("netprofitdetails.fxGainAlreadyIncluded")
        : netprofitdetailsText("netprofitdetails.fxLossAlreadyIncluded"),
      Math.abs(postedFx),
    ]);
  }
  return rows;
}

/** Compare the Sales Report and Analytics expense figures with same-period balance movements. */
export function ErpNetPositionSalesProfit({ companyId, fromDate, toDate, reconciliation }: Props) {
  const { t, tNode } = useModuleTranslation(netprofitdetailsCatalog);
  const { formatHistoricalBaseAmount: formatAmount } = useCurrencyContext();
  const { sales, expense, indirect } = useErpNetPositionSalesProfitReports(
    companyId,
    fromDate,
    toDate,
    Boolean(reconciliation)
  );
  const { data, isError } = sales;
  const totals = data?.totals;
  const renderProfitUnavailable = () =>
    reconciliation && (isError || totals) ? (
      <p role="status" className="text-sm text-muted-foreground">
        {t("netprofitdetails.salesCostProfitIs")}
      </p>
    ) : null;
  if (!totals || isError || ![totals.totalSales, totals.totalCost, totals.costProfit].every(Number.isFinite))
    return renderProfitUnavailable();
  const bridge =
    reconciliation &&
    salesProfitBridge(totals, indirect, reconciliation, expense.data?.inventoryCostBasisExpense != null);
  const basis = bridge?.totals ?? totals;
  const rows = summaryRows(basis, totals.totalCost, indirect, reconciliation);
  const kinshasaAllTime = Boolean(reconciliation?.kinshasa && !fromDate && !toDate);
  const signedAmount = (amount: number) => (amount > 0 ? `+${formatAmount(amount)}` : formatAmount(amount));
  const renderReconciliation = () =>
    !reconciliation ? (
      <p className="text-xs text-muted-foreground">{t("netprofitdetails.netPositionShowsBalance")}</p>
    ) : expense.isPending || expense.isError ? (
      <p className="text-xs text-muted-foreground" role="status">
        {expense.isError
          ? t("netprofitdetails.indirectExpensesAreUnavailable")
          : t("netprofitdetails.loadingIndirectExpenses")}
      </p>
    ) : indirect && bridge?.difference !== undefined ? (
      <section aria-label={t("netprofitdetails.howProfitConnectsTo")} className="space-y-3 border-t pt-3">
        <h3 className="text-sm font-semibold">{t("netprofitdetails.howProfitConnectsTo")}</h3>
        <dl className="divide-y text-sm">
          {comparisonRows({ ...bridge, difference: bridge.difference }, reconciliation, fromDate, kinshasaAllTime).map(
            ([label, amount]) => (
              <div key={label} className="flex justify-between gap-3 py-2">
                <dt>{label}</dt>
                <dd className="font-semibold tabular-nums">
                  {label === t("netprofitdetails.differenceBetweenTheReports")
                    ? signedAmount(amount)
                    : formatAmount(amount)}
                </dd>
              </div>
            )
          )}
        </dl>
        {bridge.zambiaNetDeductions !== undefined && (
          <p className="text-sm" aria-label={t("netprofitdetails.zambiaNetPositionComparison")}>
            {tNode("netprofitdetails.costProfitMinusNet", {
              costProfit: (
                <span className="mt-1 block font-mono tabular-nums">
                  {formatAmount(basis.costProfit)} − {formatAmount(bridge.zambiaNetDeductions)} ={" "}
                  {formatAmount(differencePositionMoney(basis.costProfit, bridge.zambiaNetDeductions))}
                </span>
              ),
            })}
          </p>
        )}
        <p className="text-xs text-muted-foreground">{bridgeExplanation(reconciliation, kinshasaAllTime)}</p>
        <details className="space-y-2 text-sm">
          <summary className="cursor-pointer font-medium">{t("netprofitdetails.showTheAmountsBehind")}</summary>
          <dl className="space-y-1">
            {detailRows(bridge, reconciliation, fromDate).map(([label, amount]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt>{label}</dt>
                <dd className="tabular-nums">{formatAmount(amount)}</dd>
              </div>
            ))}
          </dl>
        </details>
        {buildReconciliationAssets(reconciliation, formatAmount)}
      </section>
    ) : null;
  const renderProfitHeading = () => (
    <h2 className="text-sm font-semibold">
      {fromDate || toDate
        ? t("netprofitdetails.salesCostProfitFor")
        : reconciliation
          ? t("netprofitdetails.allTimeSalesCost")
          : t("netprofitdetails.todaySSalesCost")}
    </h2>
  );
  return (
    <Card data-testid="erp-net-position-sales-profit">
      <CardContent className="space-y-2 p-4">
        {renderProfitHeading()}
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          {rows.map(([label, amount]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{formatAmount(amount)}</dd>
            </div>
          ))}
        </dl>
        {renderReconciliation()}
      </CardContent>
    </Card>
  );
}

function buildReconciliationAssets(
  reconciliation: NonNullable<Props["reconciliation"]>,
  formatAmount: ReturnType<typeof useCurrencyContext>["formatHistoricalBaseAmount"]
) {
  return (
    !!(reconciliation.assets?.length || reconciliation.liabilities?.length) && (
      <details className="space-y-2 text-sm">
        <summary className="cursor-pointer font-medium">
          <NetprofitdetailsMessage k="netprofitdetails.whatWeHaveAnd" />
        </summary>
        <dl className="space-y-1">
          {[
            ...(reconciliation.assets ?? []).map(
              ({ name, value }) => [netprofitdetailsText("netprofitdetails.whatWeHave2"), name, value] as const
            ),
            ...(reconciliation.liabilities ?? []).map(
              ({ name, value }) => [netprofitdetailsText("netprofitdetails.whatWeOwe2"), name, value] as const
            ),
          ].map(([side, name, value]) => (
            <div key={`${side}:${name}`} className="flex justify-between gap-3">
              <dt>
                {side} · {name}
              </dt>
              <dd className="tabular-nums">{formatAmount(value)}</dd>
            </div>
          ))}
        </dl>
      </details>
    )
  );
}
