import { Calendar } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CoreErpHeaderActions, CoreErpPage } from "@/components/ui/core-erp-mobile";
import { PageHeader } from "@/components/PageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { useStockItemHistoryState } from "./useStockItemHistoryState";
import { StockItemHistoryCardContent } from "./StockItemHistoryCardContent";
import { useCompany } from "@/contexts/CompanyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog, stockItemsText } from "@/i18n/catalog/stock-items";

export default function StockItemHistory() {
  const { t, tNode } = useModuleTranslation(stockItemsCatalog);
  const {
    handleBack,
    formatAmount,
    selectedYear,
    setSelectedYear,
    periodFilter,
    setPeriodFilter,
    isLoading,
    isError,
    data,
    refetch,
    years,
    chartData,
    handleMonthClick,
  } = useStockItemHistoryState();
  const { selectedCompany } = useCompany();

  if (isLoading) {
    return (
      <CoreErpPage className="w-full min-w-0 max-w-full space-y-6 p-0 sm:p-4">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-[400px] w-full" />
      </CoreErpPage>
    );
  }

  if (isError && !data) {
    return (
      <CoreErpPage className="w-full min-w-0 max-w-full p-0 sm:p-4">
        <ErrorState onAction={() => void refetch()} actionLabel={t("stock-items.tryAgain")} />
      </CoreErpPage>
    );
  }

  return (
    <CoreErpPage className="w-full min-w-0 max-w-full p-0 sm:p-4">
      <PageHeader
        title={t("stock-items.stockItemMonthlySummary")}
        onBack={handleBack}
        meta={
          data?.stockItem && (
            <span className="wrap-break-word" data-testid="text-item-name">
              {data.stockItem.name} ({data.stockItem.code})
            </span>
          )
        }
      >
        <CoreErpHeaderActions aria-label={t("stock-items.stockHistoryFilters")}>
          <ReportPeriodFilter
            jumpMode="day"
            value={periodFilter}
            onChange={setPeriodFilter}
            data-testid="period-filter"
          />
          <HistoryExportMenu data={data} periodFilter={periodFilter} selectedYear={selectedYear} />
          <div className="flex min-w-0 items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
            {renderSelectYear(selectedYear, setSelectedYear, years)}
          </div>
        </CoreErpHeaderActions>
      </PageHeader>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="wrap-break-word text-lg">
            {tNode("stock-items.monthlySummary2", { selectedYear })}
          </CardTitle>
        </CardHeader>
        <StockItemHistoryCardContent
          data={data}
          formatAmount={formatAmount}
          handleMonthClick={handleMonthClick}
          filterScope={[
            selectedCompany?.id ?? "none",
            selectedCompany?.role,
            data?.stockItem.id ?? "none",
            selectedYear,
            periodFilter.fromDate,
            periodFilter.toDate,
          ].join("|")}
        />
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">{t("stock-items.monthlyActivityChart")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[250px] sm:h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="name" className="text-xs" />
                <YAxis className="text-xs" />
                {renderTooltip()}
                <Legend />
                <Bar dataKey="Inwards" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Outwards" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </CoreErpPage>
  );
}

function renderSelectYear(
  selectedYear: string,
  setSelectedYear: React.Dispatch<React.SetStateAction<string>>,
  years: number[]
) {
  return (
    <Select value={selectedYear} onValueChange={setSelectedYear}>
      <SelectTrigger
        className="w-full sm:w-[120px]"
        data-testid="select-year"
        aria-label={stockItemsText("stock-items.year")}
      >
        <SelectValue placeholder={stockItemsText("stock-items.year")} />
      </SelectTrigger>
      <SelectContent>
        {years.map((y) => (
          <SelectItem key={y} value={y.toString()}>
            {y}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function renderTooltip() {
  return (
    <Tooltip
      contentStyle={{
        backgroundColor: "hsl(var(--card))",
        borderColor: "hsl(var(--border))",
        borderRadius: "var(--radius)",
      }}
    />
  );
}

function HistoryExportMenu({
  data,
  periodFilter,
  selectedYear,
}: {
  data: ReturnType<typeof useStockItemHistoryState>["data"];
  periodFilter: ReturnType<typeof useStockItemHistoryState>["periodFilter"];
  selectedYear: string;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <RowsExportMenu
      title={t("stock-items.monthlySummary", {
        name: data?.stockItem.name ?? t("stock-items.stockItem"),
        selectedYear,
      })}
      sheetName={t("stock-items.monthlySummary3")}
      rows={data?.monthlyData ?? []}
      columns={[
        { header: t("stock-items.month"), value: (m) => m.monthName },
        {
          header: t("stock-items.inwardsQuantity"),
          value: (m) => (m.inwardQty > 0 ? m.inwardQty : null),
          type: "number",
        },
        {
          header: t("stock-items.inwardsValue"),
          value: (m) => (m.inwardValue > 0 ? m.inwardValue : null),
          type: "number",
        },
        {
          header: t("stock-items.outwardsQuantity"),
          value: (m) => (m.outwardQty > 0 ? m.outwardQty : null),
          type: "number",
        },
        {
          header: t("stock-items.outwardsValue"),
          value: (m) => (m.outwardValue > 0 ? m.outwardValue : null),
          type: "number",
        },
        { header: t("stock-items.closingQuantity"), value: (m) => m.closingQty || null, type: "number" },
        { header: t("stock-items.closingValue"), value: (m) => m.closingValue || null, type: "number" },
      ]}
      footer={
        data
          ? [
              "Grand Total",
              data.grandTotal.inwardQty || 0,
              data.grandTotal.inwardValue || 0,
              data.grandTotal.outwardQty || 0,
              data.grandTotal.outwardValue || 0,
              data.grandTotal.closingQty || 0,
              data.grandTotal.closingValue || 0,
            ]
          : undefined
      }
      resource="erp.stock_items"
      period={{ from: periodFilter.fromDate, to: periodFilter.toDate }}
    />
  );
}
