import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card } from "@/components/ui/card";
import { Package, ChevronRight } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { ErpPage } from "@/erp-core";
import { formatFixed, formatStockBalance } from "@/lib/format/numbers";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { EmptyState, LoadingRows } from "@/components/ui/display-state";
import { ErrorState } from "@/components/ui/page-state";
import { financialNumberClassName } from "@/components/ui/page-shell";
import { cn } from "@/lib/utils";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { openingClosingColumns } from "@/pages/stock-ledger/stockBalanceColumnHeaders";
import { ColumnFilterToolbar, FilteredNote } from "@/pages/stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockSummaryCatalog, StockSummaryMessage } from "@/i18n/catalog/stock-summary";

interface StockGroupSummary {
  id: number;
  code: string;
  name: string;
  opening: {
    quantity: number;
    rate: number;
    value: number;
  };
  closing: {
    quantity: number;
    rate: number;
    value: number;
  };
  itemCount: number;
}

interface OpeningStockData {
  stockGroups: StockGroupSummary[];
  grandTotal: {
    opening: { quantity: number; value: number };
    closing: { quantity: number; value: number };
  };
}

export default function OpeningStockSummary() {
  const { t } = useModuleTranslation(stockSummaryCatalog);

  const [, navigate] = useLocation();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();

  const { data, isLoading, isError, refetch } = useQuery<OpeningStockData>({
    queryKey: erpCompanyDataKey("/api/reports/opening-stock-summary", selectedCompany?.id),
    enabled: !!selectedCompany?.id,
  });

  const allGroups = data?.stockGroups ?? [];
  const groups = useLoadedTableColumnMenus(
    allGroups,
    openingClosingColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role]),
    "opening-stock-groups"
  );

  const handleGroupClick = (groupId: number, groupName: string) => {
    navigate(`/opening-stock/${groupId}?name=${encodeURIComponent(groupName)}`);
  };

  const openingRate =
    data?.grandTotal?.opening?.quantity && data.grandTotal.opening.quantity > 0
      ? data.grandTotal.opening.value / data.grandTotal.opening.quantity
      : 0;
  const closingRate =
    data?.grandTotal?.closing?.quantity && data.grandTotal.closing.quantity > 0
      ? data.grandTotal.closing.value / data.grandTotal.closing.quantity
      : 0;

  const renderOpeningRows = () => {
    if (isLoading) return <LoadingRows />;
    if (isError && !data)
      return <ErrorState onAction={() => void refetch()} actionLabel={t("stock-summary.tryAgain")} className="m-4" />;
    if (groups.active && allGroups.length > 0 && groups.filteredRows.length === 0)
      return <p className="p-6 text-center text-sm text-muted-foreground">{t("stock.opening.noMatches")}</p>;
    if (allGroups.length)
      return groups.filteredRows.map((group) => renderOpeningStockSummaryButton(group, handleGroupClick, formatAmount));
    return (
      <EmptyState
        title={t("stock.opening.noOpeningStockData")}
        description={t("stock.opening.emptyHint")}
        icon={<Package className="h-5 w-5" />}
      />
    );
  };
  return (
    <ErpPage
      title={t("stock.opening.openingStockSummary")}
      subtitle={selectedCompany?.name}
      icon={<Package className="h-5 w-5" />}
      headerActions={<OpeningStockExportMenu data={data} openingRate={openingRate} closingRate={closingRate} />}
    >
      {allGroups.length > 0 && (
        <ColumnFilterToolbar testId="opening-stock-groups-filters" label={t("stock.opening.filters")}>
          {openingClosingColumns.fields.map((field) => (
            <span key={field}>{groups.render(field, "desktop")}</span>
          ))}
        </ColumnFilterToolbar>
      )}
      {groups.active && (
        <FilteredNote
          shown={groups.filteredRows.length}
          total={allGroups.length}
          clear={groups.clear}
          testId="opening-stock-groups-filtered"
        />
      )}
      <Card className="overflow-hidden">
        {renderOpeningStockSummaryDiv()}

        <div className="divide-y">{renderOpeningRows()}</div>

        {data?.grandTotal && (
          <OpeningStockTotals
            totals={data.grandTotal}
            openingRate={openingRate}
            closingRate={closingRate}
            formatAmount={formatAmount}
          />
        )}
      </Card>
    </ErpPage>
  );
}

function OpeningStockExportMenu({
  data,
  openingRate,
  closingRate,
}: {
  data: OpeningStockData | undefined;
  openingRate: number;
  closingRate: number;
}) {
  const { t } = useModuleTranslation(stockSummaryCatalog);
  return (
    <RowsExportMenu
      title={t("stock.opening.openingStockSummary")}
      rows={data?.stockGroups ?? []}
      columns={[
        { header: t("stock-summary.particulars"), value: (group) => group.name },
        {
          header: t("stock-summary.openingQuantityBl"),
          value: (group) => group.opening.quantity || null,
          type: "number",
        },
        { header: t("stock-summary.openingRate"), value: (group) => group.opening.rate || null, type: "number" },
        { header: t("stock-summary.openingValue"), value: (group) => group.opening.value || null, type: "number" },
        {
          header: t("stock-summary.closingQuantityBl"),
          value: (group) => group.closing.quantity || null,
          type: "number",
        },
        { header: t("stock-summary.closingRate"), value: (group) => group.closing.rate || null, type: "number" },
        { header: t("stock-summary.closingValue"), value: (group) => group.closing.value || null, type: "number" },
      ]}
      footer={
        data?.grandTotal
          ? [
              "Grand Total",
              data.grandTotal.opening.quantity,
              openingRate || null,
              data.grandTotal.opening.value || null,
              data.grandTotal.closing.quantity,
              closingRate || null,
              data.grandTotal.closing.value || null,
            ]
          : undefined
      }
      resource="erp.inventory"
    />
  );
}

function renderOpeningStockSummaryButton(
  group: StockGroupSummary,
  handleGroupClick: (groupId: number, groupName: string) => void,
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"]
) {
  return (
    <button
      type="button"
      key={group.id}
      className="grid w-full grid-cols-2 p-2 text-start hover-elevate focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:grid-cols-7 phone-land:grid-cols-2 sm:p-3"
      onClick={() => handleGroupClick(group.id, group.name)}
      data-testid={`row-stock-group-${group.id}`}
    >
      <span className="flex min-w-0 items-center gap-1 truncate text-xs font-medium sm:text-sm">
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
        <span className="truncate">{group.name}</span>
      </span>
      <span className={cn(financialNumberClassName, "text-sm")}>{formatStockBalance(group.opening.quantity)}</span>
      <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
        {group.opening.rate === 0 ? "" : formatAmount(group.opening.rate)}
      </span>
      <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
        {group.opening.value === 0 ? "" : formatAmount(group.opening.value)}
      </span>
      <span className={cn(financialNumberClassName, "hidden border-s ps-2 text-sm sm:block")}>
        {formatStockBalance(group.closing.quantity)}
      </span>
      <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
        {group.closing.rate === 0 ? "" : formatAmount(group.closing.rate)}
      </span>
      <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
        {group.closing.value === 0 ? "" : formatAmount(group.closing.value)}
      </span>
    </button>
  );
}

function renderOpeningStockSummaryDiv() {
  return (
    <div className="bg-primary text-primary-foreground">
      <div className="grid grid-cols-2 p-2 text-xs font-semibold sm:grid-cols-7 phone-land:grid-cols-2 sm:p-3 sm:text-sm">
        <div>
          <StockSummaryMessage k="stock.opening.particulars" />
        </div>
        <div className="border-s border-primary-foreground/30 text-center sm:col-span-3">
          <StockSummaryMessage k="stock.opening.openingBalance" />
        </div>
        <div className="hidden border-s border-primary-foreground/30 text-center sm:col-span-3 sm:block">
          <StockSummaryMessage k="stock.opening.closingBalance" />
        </div>
      </div>
      <div className="grid grid-cols-2 px-2 pb-2 text-xs sm:grid-cols-7 phone-land:grid-cols-2 sm:px-3">
        <div />
        <div className="border-s border-primary-foreground/30 ps-2 text-end">
          <StockSummaryMessage k="stock.opening.quantity" />
        </div>
        <div className="hidden text-end sm:block">
          <StockSummaryMessage k="stock.opening.rate" />
        </div>
        <div className="hidden text-end sm:block">
          <StockSummaryMessage k="stock.opening.value" />
        </div>
        <div className="hidden border-s border-primary-foreground/30 ps-2 text-end sm:block">
          <StockSummaryMessage k="stock.opening.quantity" />
        </div>
        <div className="hidden text-end sm:block">
          <StockSummaryMessage k="stock.opening.rate" />
        </div>
        <div className="hidden text-end sm:block">
          <StockSummaryMessage k="stock.opening.value" />
        </div>
      </div>
    </div>
  );
}

function OpeningStockTotals({
  totals,
  openingRate,
  closingRate,
  formatAmount,
}: {
  totals: OpeningStockData["grandTotal"];
  openingRate: number;
  closingRate: number;
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
}) {
  const { t } = useModuleTranslation(stockSummaryCatalog);
  return (
    <div className="border-t-2 border-primary bg-muted/50">
      <div className="grid grid-cols-2 p-2 font-bold sm:grid-cols-7 phone-land:grid-cols-2 sm:p-3">
        <div className="text-xs sm:text-sm">{t("stock.opening.grandTotal")}</div>
        <div className={financialNumberClassName}>{formatFixed(totals.opening.quantity)} BL</div>
        <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
          {openingRate === 0 ? "" : formatAmount(openingRate)}
        </div>
        <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
          {totals.opening.value === 0 ? "" : formatAmount(totals.opening.value)}
        </div>
        <div className={cn(financialNumberClassName, "hidden border-s ps-2 sm:block")}>
          {formatFixed(totals.closing.quantity)} BL
        </div>
        <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
          {closingRate === 0 ? "" : formatAmount(closingRate)}
        </div>
        <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
          {totals.closing.value === 0 ? "" : formatAmount(totals.closing.value)}
        </div>
      </div>
    </div>
  );
}
