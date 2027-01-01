// Extracted from ./SalesReportLegacy.tsx
import { usePartnerName } from "@/hooks/usePartnerName";
import { CodeLabel } from "@/components/CodeLabel";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { TrendingUp, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatQuantity } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ErrorState } from "@/components/ui/page-state";
import type { useSalesReportLegacyModel } from "./SalesReportLegacyModel";
import { useMemo } from "react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { FilterNoMatchesMessage } from "@/pages/stock-ledger/columnFilterParts";
import { TABLE_CLASS, TOOLBAR_CLASS } from "./salesReportStyles";
import { salesReportGroupColumns } from "./salesReportGroupColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog, salesReportText } from "@/i18n/catalog/sales-report";

export function SalesReportGroupedTable({ sr }: { sr: ReturnType<typeof useSalesReportLegacyModel> }) {
  const { t, tNode } = useModuleTranslation(salesReportCatalog);
  const multi = sr.isMultiCompanyMode;
  const partner = usePartnerName();
  const columns = useMemo(() => salesReportGroupColumns(sr.grouping, multi), [sr.grouping, multi]);
  const rules = useToolbarColumnRules(
    sr.isLoading || sr.isError ? [] : sr.filteredGroupedData,
    columns,
    // A new report request is a new dataset: its rules start empty.
    [sr.selectedCompany?.id ?? "none", multi ? "all" : "one", sr.reportScopeKey].join("|"),
    "sales-report-groups",
    t("sales-report.salesReportColumnFilters")
  );
  const hasGroups = sr.filteredGroupedData.length > 0;
  return (
    <div className="space-y-2">
      <div className={TOOLBAR_CLASS}>{rules.controls}</div>
      <p className="text-xs text-muted-foreground mb-3">
        {tNode("sales-report.salesByClickAny", {
          value: <CodeLabel code={sr.grouping} />,
          value2:
            sr.filteredGroupedData.length > 0 &&
            ` ${t("sales-report.rows", { count: sr.filteredGroupedData.length, count2: sr.filteredGroupedData.length })}`,
        })}
      </p>
      <div className={TABLE_CLASS}>
        <DataTable
          columns={salesGroupColumns(sr, partner)}
          rows={rules.filteredRows}
          rowKey={(group) => group.date}
          rowProps={(group) => ({ "data-testid": `row-sale-${group.date}`, className: "hover:bg-muted/40" })}
          isRowSelected={(group) => sr.selectedRowDate === group.date}
          onRowClick={(group) => sr.handleRowClick(group)}
          loading={sr.isLoading}
          error={!sr.isLoading && sr.isError}
          errorMessage={
            <ErrorState
              title={t("sales-report.salesReportUnavailable")}
              description={t("sales-report.theSalesDataCould")}
              actionLabel={t("sales-report.retryReport")}
              onAction={() => void sr.refetchReport()}
            />
          }
          emptyMessage={hasGroups ? <FilterNoMatchesMessage /> : <NoSales />}
          footerWhenEmpty={hasGroups}
        />
      </div>
    </div>
  );
}
function NoSales() {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
        <TrendingUp className="h-5 w-5 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium">{t("sales-report.noSalesFound")}</p>
      <p className="text-xs text-muted-foreground">{t("sales-report.tryAdjustingYourDate")}</p>
    </div>
  );
}

function CreditSaleBadge() {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <Badge
      variant="secondary"
      className="text-xs no-default-active-elevate bg-warning-soft text-warning-soft-foreground"
    >
      {t("sales-report.credit")}
    </Badge>
  );
}

type SalesReportModel = ReturnType<typeof useSalesReportLegacyModel>;
type SalesGroup = SalesReportModel["filteredGroupedData"][number];

const profitClass = (profit: number) =>
  profit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground";

/** An amount of the group, with the report's own total under it. */
function amountColumn(
  id: string,
  header: string,
  read: (group: SalesGroup) => string,
  total: string,
  look: { wideScreenOnly?: boolean; tone?: (group: SalesGroup) => string; totalTone?: string } = {}
): DataTableColumn<SalesGroup> {
  const visibility = look.wideScreenOnly ? "hidden sm:table-cell" : "";
  return {
    id,
    header,
    headerClassName: cn("text-xs h-9 font-semibold", visibility),
    align: "end",
    className: (group) => cn("py-3 text-sm", visibility, look.tone?.(group)),
    cell: read,
    footer: total,
    footerClassName: cn("py-3 text-sm", visibility, look.totalTone),
    phone: look.wideScreenOnly ? "hidden" : undefined,
  };
}

/** Totals are the report's server totals, not the column-filtered rows. */
function salesGroupColumns(
  { formatAmount, totals }: SalesReportModel,
  partner: { partner: string }
): DataTableColumn<SalesGroup>[] {
  const muted = () => "text-muted-foreground";
  const signed = (profit: number) => `${profit < 0 ? "-" : ""}${formatAmount(Math.abs(profit))}`;
  return [
    {
      id: "date",
      header: salesReportText("sales-report.date"),
      headerClassName: "text-xs h-9 font-semibold",
      className: "font-medium py-3",
      cell: (group) => (
        <div className="flex items-center gap-2">
          {group.displayDate}
          <SaleKindBadge group={group} />
        </div>
      ),
      footer: salesReportText("sales-report.total"),
      footerClassName: "py-3 text-xs uppercase tracking-wide text-muted-foreground",
    },
    amountColumn(
      "items",
      salesReportText("sales-report.items"),
      (group) => formatQuantity(group.itemCount, 0),
      formatQuantity(totals.itemCount, 0),
      { wideScreenOnly: true }
    ),
    amountColumn(
      "quantity",
      salesReportText("sales-report.qty"),
      (group) => formatQuantity(group.totalQty, 0),
      formatQuantity(totals.totalQty, 0)
    ),
    amountColumn(
      "sales",
      salesReportText("sales-report.totalSales"),
      (group) => formatAmount(group.totalSales),
      formatAmount(totals.totalSales)
    ),
    amountColumn(
      "cost",
      salesReportText("sales-report.costPrice"),
      (group) => formatAmount(group.totalCost),
      formatAmount(totals.totalCost),
      { wideScreenOnly: true, tone: muted }
    ),
    amountColumn(
      "cost-profit",
      salesReportText("sales-report.costProfit"),
      (group) => signed(group.costProfit),
      signed(totals.costProfit),
      {
        wideScreenOnly: true,
        tone: (group) => `font-semibold ${profitClass(group.costProfit)}`,
        totalTone: profitClass(totals.costProfit),
      }
    ),
    amountColumn(
      "configured-cost",
      salesReportText("sales-report.hassanSPrice", partner),
      (group) => formatAmount(group.totalConfiguredCost),
      formatAmount(totals.totalConfiguredCost),
      { wideScreenOnly: true, tone: muted }
    ),
    amountColumn(
      "configured-profit",
      salesReportText("sales-report.hassanSProfit", partner),
      (group) => signed(group.configuredProfit),
      signed(totals.configuredProfit),
      {
        wideScreenOnly: true,
        tone: (group) => `font-semibold ${profitClass(group.configuredProfit)}`,
        totalTone: profitClass(totals.configuredProfit),
      }
    ),
    {
      id: "open",
      header: "",
      headerClassName: "text-xs h-9 w-8",
      className: "py-3",
      cell: () => <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />,
      phone: "hidden",
    },
  ];
}

function SaleKindBadge({ group }: { group: SalesGroup }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  if (group.hasMixedSales) {
    return (
      <Badge variant="info" className="text-xs no-default-active-elevate">
        {t("sales-report.creditCash")}
      </Badge>
    );
  }
  return group.isCreditSale ? <CreditSaleBadge /> : null;
}
