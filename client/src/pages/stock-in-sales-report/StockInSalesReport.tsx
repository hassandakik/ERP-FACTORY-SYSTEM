import { useSearch } from "wouter";
import { Coins, DollarSign, GitCompare, Layers, Package, PackagePlus, TrendingDown, TrendingUp } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { QUIET_HEADER_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { StatCard } from "@/components/StatCard";
import { ErpReportExportMenu, ErpReportPrintFooter } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { formatQuantity } from "@/lib/format";

import StockInSalesReportComparison from "./StockInSalesReportComparison";
import StockInSalesReportDetail from "./StockInSalesReportDetail";
import { StockInSalesReportFilterBar } from "./StockInSalesReportFilterBar";
import { useStockInSalesReportSummaryModel } from "./StockInSalesReportSummaryModel";
import { StockInSalesReportPeriodTable } from "./StockInSalesReportPeriodTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockInSalesReportCatalog } from "@/i18n/catalog/stock-in-sales-report";

export default function StockInSalesReport() {
  const view = new URLSearchParams(useSearch()).get("view");
  if (view === "detail") return <StockInSalesReportDetail />;
  if (view === "comparison") return <StockInSalesReportComparison />;
  return <StockInSalesReportSummary />;
}

function StockInSalesReportSummary() {
  const { t, tNode } = useModuleTranslation(stockInSalesReportCatalog);
  const m = useStockInSalesReportSummaryModel();

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 p-0 sm:p-6">
      <div className={QUIET_HEADER_CLASS}>
        <PageHeader
          title={t("stock-in-sales-report.stockSalesReport")}
          onBack={() => m.navigate("/sales-report")}
          backButtonTestId="button-back-stock-in-sales"
          meta={
            <span>
              {tNode("stock-in-sales-report.stockAndSalesOverview", {
                value: m.selectedCompany?.name ? ` · ${m.selectedCompany.name}` : "",
              })}
            </span>
          }
        >
          <Button variant="outline" size="sm" onClick={m.openComparison} data-testid="button-stock-in-sales-compare">
            <GitCompare className="me-2 h-4 w-4" /> {t("stock-in-sales-report.compare")}
          </Button>
          <ErpReportExportMenu
            size="sm"
            className="gap-2"
            busy={m.isExporting}
            disabled={m.rows.length === 0 || m.isFetching || m.isLoading}
            options={[
              {
                id: "stock-sales-excel",
                label: t("stock-in-sales-report.exportExcel"),
                kind: "excel",
                onSelect: m.exportExcel,
              },
              {
                id: "stock-sales-csv",
                label: t("stock-in-sales-report.exportCsv"),
                kind: "csv",
                onSelect: m.exportCsv,
              },
              {
                id: "stock-sales-print",
                label: t("stock-in-sales-report.print"),
                kind: "print",
                onSelect: () => window.print(),
              },
            ]}
          />
        </PageHeader>
      </div>

      <PeriodSummaryPills m={m} />

      <div className={SURFACE_CLASS}>
        <div className="border-b p-3 print:hidden sm:p-4">
          <StockInSalesReportFilterBar m={m} />
        </div>

        <StockInSalesReportPeriodTable m={m} />
      </div>

      <ErpReportPrintFooter
        title={t("stock-in-sales-report.stockSalesReport")}
        companyName={m.selectedCompany?.name}
        fromDate={m.periodFilter.fromDate}
        toDate={m.periodFilter.toDate}
      />
    </div>
  );
}

function PeriodSummaryPills({ m }: { m: ReturnType<typeof useStockInSalesReportSummaryModel> }) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  const { summary } = m;
  const loss = summary.costProfit < 0;
  const card = (testId: string, value: string) => ({
    filled: true,
    compact: true,
    loading: m.isLoading,
    value: <span data-testid={testId}>{value}</span>,
  });
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6" aria-busy={m.isLoading || m.isFetching}>
      <StatCard
        {...card("text-opening-stock-qty", formatQuantity(summary.openingStockQty, 0))}
        title={t("stock-in-sales-report.openingStock")}
        icon={Package}
        tone="default"
      />
      <StatCard
        {...card("text-stock-in-qty", formatQuantity(summary.stockInQty, 0))}
        title={t("stock-in-sales-report.stockIn")}
        icon={PackagePlus}
        tone="info"
      />
      <StatCard
        {...card("text-stock-in-hand-qty", formatQuantity(summary.closingStockQty, 0))}
        title={t("stock-in-sales-report.stockInHand")}
        icon={Layers}
        tone="primary"
      />
      <StatCard
        {...card("text-stock-in-hand-value", m.formatRoundedAmount(summary.closingStockValue))}
        title={t("stock-in-sales-report.stockValue")}
        icon={Coins}
        tone="chart-4"
      />
      <StatCard
        {...card("text-stock-in-sales-total-sales", m.formatRoundedAmount(summary.totalSales))}
        title={t("stock-in-sales-report.sales")}
        icon={DollarSign}
        tone="warning"
      />
      <StatCard
        {...card("text-stock-in-sales-profit", m.formatSignedRoundedAmount(summary.costProfit))}
        title={t("stock-in-sales-report.grossProfit")}
        icon={loss ? TrendingDown : TrendingUp}
        tone={loss ? "destructive" : "success"}
      />
    </div>
  );
}
