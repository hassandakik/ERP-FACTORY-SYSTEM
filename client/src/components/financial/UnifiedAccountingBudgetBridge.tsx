import { isHiddenPage } from "@shared/hiddenPages";
/**
 * Unified Accounting Phase 12 — read-only view into the existing Cost Centers
 * reporting service. This is an analytical dimension, NEVER a second GL/P&L.
 * ERP and Factory use their existing per-company report/permission boundaries.
 */
import { ErrorText } from "@/components/error-help/ErrorText";
import { useQuery } from "@tanstack/react-query";
import { readCostCenterApi } from "@/api/costCentersApi";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format/numbers";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog, FinancialMessage, financialText } from "@/i18n/catalog/financial";

type CostCenterMode = "erp" | "factory" | "properties";
type Center = BudgetSummary["centers"][number];
type Month = BudgetSummary["months"][number];
type BudgetSummary = {
  scope: string;
  companyIds: number[];
  currency: string;
  period: { from: string; to: string; budgetBasis: string };
  totals: {
    expense: string;
    inventoryCost: string;
    budget: string;
    unallocated: string;
    recognizedExpense: string;
    variance: string;
    unallocatedApplicable: boolean;
  };
  centers: Array<{
    companyId: number;
    costCenterId: number;
    code: string;
    name: string;
    expense: string;
    budget: string;
    variance: string;
    inventoryCost: string;
    utilization: string | null;
  }>;
  months: Array<{
    month: string;
    expense: string;
    unallocated: string;
    budget: string;
    variance: string;
  }>;
};

const displayMoney = (value: string) =>
  formatNumber(Number(value), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b pb-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-semibold tabular-nums">{displayMoney(value)} USD</p>
    </div>
  );
}

function OpenCostCentersButton({ onOpen }: { onOpen: () => void }) {
  const { t } = useModuleTranslation(financialCatalog);
  if (isHiddenPage("/cost-centers")) return null;
  return (
    <Button variant="outline" onClick={onOpen}>
      {t("financial.openCostCenters")}
    </Button>
  );
}

export function UnifiedAccountingBudgetBridge({
  companyId,
  fromDate,
  asOfDate,
  mode,
  onOpenCostCenters,
}: {
  companyId: number;
  fromDate: string;
  asOfDate: string;
  mode: CostCenterMode;
  onOpenCostCenters: () => void;
}) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  const supported = mode !== "properties";
  const baseUrl = mode === "factory" ? "/api/factory/cost-centers" : "/api/cost-centers";
  const query = new URLSearchParams({
    fromDate,
    toDate: asOfDate,
    treatment: "ALL",
  });
  const { data, isLoading, isError, error, refetch } = useQuery<BudgetSummary>({
    queryKey: ["unified-accounting", "phase12", mode, companyId, fromDate, asOfDate],
    queryFn: () => readCostCenterApi<BudgetSummary>(baseUrl + "/reports/summary?" + query.toString()),
    enabled: supported && Number.isSafeInteger(companyId) && companyId > 0 && fromDate <= asOfDate,
    staleTime: 30000,
    retry: false,
  });
  const validScope =
    data?.scope === "company" &&
    data.companyIds.length === 1 &&
    data.companyIds[0] === companyId &&
    data.period.from === fromDate &&
    data.period.to === asOfDate &&
    data.currency === "USD";
  const centers = validScope ? data.centers.filter((center) => center.companyId === companyId) : [];
  return (
    <Card data-testid="unified-accounting-phase12-budget">
      <CardHeader>
        <CardTitle>{t("financial.costCenterBudgets")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("financial.existingCostCenters")}</p>
        {!supported ? (
          <p className="text-sm text-muted-foreground">{t("financial.propertiesRentals")}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <OpenCostCentersButton onOpen={onOpenCostCenters} />
              <Button variant="outline" onClick={voidAsync(() => refetch())} disabled={isLoading}>
                {t("financial.refreshAnalytical")}
              </Button>
            </div>
            {isLoading && <p className="text-sm text-muted-foreground">{t("financial.loadingCompanyCost")}</p>}
            {isError && (
              <ErrorText role="alert" className="text-sm text-destructive">
                {tNode("financial.costCenterReporting", { message: (error as Error).message })}
              </ErrorText>
            )}
            {data && !validScope && (
              <ErrorText role="alert" className="text-sm text-destructive">
                {t("financial.returnedCompany")}
              </ErrorText>
            )}
            {renderBudgetPeriodSummary({ data, validScope, centers })}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function money<Row>(
  id: string,
  header: string,
  read: (row: Row) => Parameters<typeof displayMoney>[0]
): DataTableColumn<Row> {
  return { id, header, numeric: true, cell: (row) => displayMoney(read(row)) };
}

function renderBudgetPeriodSummary({
  data,
  validScope,
  centers,
}: {
  data: BudgetSummary | undefined;
  validScope: boolean;
  centers: Center[];
}) {
  return (
    data &&
    validScope && (
      <>
        <p className="text-xs text-muted-foreground">
          <FinancialMessage
            k="financial.postedEligibleSource"
            params={{ from: data.period.from, to: data.period.to }}
          />
        </p>
        <BudgetMetrics data={data} />
        <CostCenterAllocationTable centers={centers} />
        {data.months.length > 0 && (
          <div className="overflow-x-auto">
            <p className="font-medium text-sm mb-2">
              <FinancialMessage k="financial.monthlyAnalytical" />
            </p>
            <DataTable
              columns={[
                {
                  id: "month",
                  header: financialText("financial.month"),
                  rowHeader: true,
                  className: "font-normal",
                  cell: (month) => month.month,
                },
                money<Month>("expense", financialText("financial.allocatedExpenseUsd2"), (month) => month.expense),
                money<Month>(
                  "unallocated",
                  financialText("financial.unallocatedExpenseUsd2"),
                  (month) => month.unallocated
                ),
                money<Month>("budget", financialText("financial.budgetUsd"), (month) => month.budget),
                money<Month>("variance", financialText("financial.varianceUsd"), (month) => month.variance),
              ]}
              rows={data.months}
              rowKey={(month) => month.month}
            />
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          <FinancialMessage k="financial.tabReadOnlyBudgets" />
        </p>
      </>
    )
  );
}

function BudgetMetrics({ data }: { data: BudgetSummary }) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <Metric label={t("financial.allocatedRecognized")} value={data.totals.expense} />
      <Metric label={t("financial.unallocatedRecognized")} value={data.totals.unallocated} />
      <Metric label={t("financial.totalRecognized")} value={data.totals.recognizedExpense} />
      <Metric label={t("financial.wholeMonthBudget")} value={data.totals.budget} />
      <Metric label={t("financial.expenseMinusBudget")} value={data.totals.variance} />
      <Metric label={t("financial.capitalizedInventorySeparate")} value={data.totals.inventoryCost} />
    </div>
  );
}

function CostCenterAllocationTable({ centers }: { centers: Center[] }) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  return (
    <div className="overflow-x-auto">
      <p className="text-start text-xs text-muted-foreground pb-2">{t("financial.costCenterAllocation")}</p>
      <DataTable
        caption={t("financial.costCenterAllocationNot")}
        emptyMessage={t("financial.noCostCentersHave")}
        columns={[
          {
            id: "center",
            header: t("financial.costCenter2"),
            rowHeader: true,
            className: "font-normal",
            cell: (center) => `${center.code} · ${center.name}`,
          },
          money<Center>("expense", t("financial.expenseUsd"), (center) => center.expense),
          money<Center>("budget", t("financial.budgetUsd"), (center) => center.budget),
          money<Center>("variance", t("financial.varianceUsd"), (center) => center.variance),
          {
            id: "utilization",
            header: t("financial.utilization"),
            numeric: true,
            cell: (center) => (center.utilization === null ? t("financial.noBudget") : center.utilization + "%"),
          },
        ]}
        rows={centers.slice(0, 12)}
        rowKey={(center) => center.companyId + ":" + center.costCenterId}
      />
      {centers.length > 12 && (
        <p className="text-xs text-muted-foreground">
          {tNode("financial.showing12CostCenters", { count: centers.length })}
        </p>
      )}
    </div>
  );
}
