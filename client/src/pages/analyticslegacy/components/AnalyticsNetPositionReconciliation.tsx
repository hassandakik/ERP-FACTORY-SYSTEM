import { useQuery } from "@tanstack/react-query";
import Decimal from "decimal.js";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { apiRequest } from "@/lib/queryClient";
import { calculateErpOperatingBridge, differenceErpReconciliation } from "@shared/erpNetPositionReconciliation";
import type { NetProfitData } from "../../netprofitdetails/NetProfitDetailsTypes";
import { formatSignedSmartCurrency } from "../accountMath";
import { AnalyticsNetPositionReconciliationNotes } from "./AnalyticsNetPositionReconciliationNotes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog, analyticsText } from "@/i18n/catalog/analytics";
import { DataTable } from "@/components/ui/data-table";

type ReconciliationRow = { label: string; value: number | null; total?: boolean };
const money = (value: Decimal.Value) => new Decimal(value).toDecimalPlaces(2).toNumber();
const diff = (a: number, b: number) => money(new Decimal(a).minus(b));
const previousDay = (iso: string) => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

async function snapshot(date: string | null): Promise<NetProfitData> {
  const suffix = date ? `&toDate=${encodeURIComponent(date)}` : "";
  const response = await apiRequest("GET", `/api/stats/net-profit?reconcile=1${suffix}`);
  if (!response.ok) throw new Error(analyticsText("analytics.couldNotLoadNet"));
  return response.json();
}

/** Reuse Net Position's actual reporting basis. The expense table is a
 * management view, not the authority for total assets minus liabilities. */
export function AnalyticsNetPositionReconciliation({
  companyId,
  startDate,
  endDate,
  analyticsOperatingExpenses,
}: {
  companyId: number;
  startDate: string | null;
  endDate: string | null;
  analyticsOperatingExpenses: number;
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["/api/stats/net-profit", companyId, "analytics-reconciliation", startDate, endDate],
    queryFn: fetchReport(endDate, startDate),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const source = data?.erpReconciliation;
  if (isLoading)
    return (
      <Card className="p-4">
        <Skeleton className="h-24 w-full" />
      </Card>
    );
  if (isError || !data || !source)
    return (
      <Card className="p-4 text-sm text-destructive" role="alert">
        {t("analytics.netPositionReconciliation")}
      </Card>
    );
  if (!source.periodicInventory)
    return <Card className="p-4 text-sm text-muted-foreground">{t("analytics.companyUsesDifferent")}</Card>;
  const bridge = calculateErpOperatingBridge(source, data);
  const settlement = data.expenses.accounts
    .filter((account) => account.code === "SUPPLIER_SETTLEMENT_VARIANCE")
    .reduce((sum, account) => new Decimal(sum).plus(account.value).toNumber(), 0);
  // Explain the difference between the expense table and the actual Net
  // Position report basis explicitly rather than silently adjusting the total.
  const expenseBasisDifference = diff(analyticsOperatingExpenses, data.expensesTotal);
  const operatingWithoutSettlement = diff(analyticsOperatingExpenses, settlement);
  const rows: ReconciliationRow[] = [
    { label: t("analytics.costProfit"), value: bridge.costProfit },
    { label: t("analytics.operatingExpenses"), value: -operatingWithoutSettlement },
    { label: t("analytics.supplierSettlementDifferencePo"), value: -settlement },
    ...(expenseBasisDifference !== 0
      ? [{ label: t("analytics.expenseReportBasisDifference"), value: expenseBasisDifference }]
      : []),
    {
      label: t("analytics.stockAdjustment"),
      value: money(new Decimal(source.stockMixingAdjustment).plus(source.inventoryCostBasisDifference ?? 0)),
    },
    { label: t("analytics.supplierSettlementDifferenceUn"), value: source.unpostedSupplierOpeningDifference ?? null },
    { label: t("analytics.otherIncomeReturns"), value: bridge.otherIncome },
    ...(bridge.containerCostCorrectionEffect !== 0
      ? [{ label: t("analytics.datedContainerCostCorrections"), value: bridge.containerCostCorrectionEffect }]
      : []),
    ...(bridge.advanceDeductionEffect !== 0
      ? [{ label: t("analytics.salaryAdvancesRecoveredThrough"), value: bridge.advanceDeductionEffect }]
      : []),
    { label: t("analytics.unexplainedOtherMovements"), value: bridge.otherBalanceSheetMovements },
    {
      label: startDate ? t("analytics.netPositionChange") : t("analytics.netPosition2"),
      value: data.netPosition,
      total: true,
    },
  ];
  const dated = !!(startDate || endDate);
  const staleProfitResult = () => {
    const stale = (data as NetProfitData & { _dashboardData?: { status?: string } })._dashboardData?.status === "stale";
    const provisional =
      stale ||
      data.currency?.totalsProvisional === true ||
      source.inventoryCostBasisDifference == null ||
      source.legacyMixingLineCount > 0 ||
      source.missingMixingDocumentCount > 0;
    return (
      <Card className="p-5 space-y-3" data-testid="analytics-net-position-reconciliation">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">{t("analytics.netPosition")}</h3>
            <ChangeOverSelectedNote startDate={startDate} endDate={endDate} />
          </div>
          <RowsExportMenu
            title={t("analytics.netPosition")}
            period={{ from: startDate ?? undefined, to: endDate ?? undefined }}
            rows={rows.filter((row) => !row.total)}
            columns={[
              { header: t("analytics.component"), value: (row) => row.label },
              { header: t("analytics.amount"), value: (row) => row.value ?? null, type: "number" },
            ]}
            footer={[startDate ? t("analytics.netPositionChange") : t("analytics.netPosition2"), data.netPosition]}
            resource="erp.analytics"
            data-testid="button-export-net-position-reconciliation"
          />
        </div>
        <ReconciliationTable rows={rows} />
        <AnalyticsNetPositionReconciliationNotes
          data={data}
          source={source}
          bridge={bridge}
          stale={stale}
          dated={dated}
          provisional={provisional}
        />
      </Card>
    );
  };
  return staleProfitResult();
}

function ReconciliationTable({ rows }: { rows: ReconciliationRow[] }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <DataTable
      rows={rows}
      rowKey={(row) => row.label}
      className="[&_thead]:sr-only"
      rowProps={(row) => ({ className: row.total ? "font-semibold bg-muted/40" : undefined })}
      columns={[
        {
          id: "component",
          header: "",
          label: t("analytics.component"),
          className: "text-sm",
          cell: (row) => row.label,
        },
        {
          id: "amount",
          header: "",
          label: t("analytics.amount"),
          numeric: true,
          className: (row) => `font-mono ${row.value != null && row.value < 0 ? "text-destructive" : ""}`,
          cell: (row) => (row.value == null ? "—" : formatSignedSmartCurrency(row.value)),
        },
      ]}
    />
  );
}

function ChangeOverSelectedNote({ startDate, endDate }: { startDate: string | null; endDate: string | null }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {startDate
        ? t("analytics.changeOverSelected")
        : endDate
          ? t("analytics.selectedEndDate")
          : t("analytics.allTime")}
    </p>
  );
}

function fetchReport(endDate: string | null, startDate: string | null) {
  return async () => {
    const closing = await snapshot(endDate);
    if (!startDate) return closing;
    const opening = await snapshot(previousDay(startDate));
    const settlement = (report: NetProfitData) =>
      report.expenses.accounts
        .filter((account) => account.code === "SUPPLIER_SETTLEMENT_VARIANCE")
        .reduce((sum, account) => new Decimal(sum).plus(account.value).toNumber(), 0);
    // Only the fields consumed by the reconciliation panel are period-diffed.
    return {
      ...closing,
      incomeTotal: diff(closing.incomeTotal, opening.incomeTotal),
      expensesTotal: diff(closing.expensesTotal, opening.expensesTotal),
      netPosition: diff(closing.netPosition, opening.netPosition),
      erpReconciliation: differenceErpReconciliation(closing.erpReconciliation, opening.erpReconciliation),
      expenses: {
        ...closing.expenses,
        accounts: [
          {
            name: analyticsText("analytics.supplierSettlementInvoiceVaria"),
            code: "SUPPLIER_SETTLEMENT_VARIANCE",
            category: "Indirect Expense",
            value: diff(settlement(closing), settlement(opening)),
          },
        ],
      },
    };
  };
}
