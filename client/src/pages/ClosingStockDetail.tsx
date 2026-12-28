import { useQuery } from "@tanstack/react-query";
import { useParams, useSearch } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Package } from "lucide-react";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ErpMobileRecordCard, ErpMobileRecordList, ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatFixed, formatStockBalance } from "@/lib/format/numbers";
import { apiRequest } from "@/lib/queryClient";

import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { closingColumns } from "@/pages/stock-ledger/stockBalanceColumnHeaders";
import { ColumnFilterToolbar, FilteredNote } from "@/pages/stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockSummaryCatalog, stockSummaryText, StockSummaryMessage } from "@/i18n/catalog/stock-summary";

interface StockItem {
  id: number;
  code: string;
  name: string;
  closing: {
    quantity: number;
    rate: number;
    value: number;
  };
}

interface ClosingStockDetailData {
  items: StockItem[];
  totals: {
    quantity: number;
    rate: number;
    value: number;
  };
}

export default function ClosingStockDetail() {
  const {
    t,
    groupName,
    handleBack,
    selectedCompany,
    data,
    allItems,
    items,
    filteredOut,
    isPhone,
    formatAmount,
    isLoading,
    isError,
    refetch,
  } = useClosingStockDetail();
  const noMatches = <p className="p-6 text-center text-sm text-muted-foreground">{t("stock.closeDetail.noMatches")}</p>;
  const renderDesktopRows = () =>
    isLoading ? (
      <div className="p-4 space-y-3">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    ) : isError && !data ? (
      <ErrorState onAction={() => void refetch()} actionLabel={t("stock-summary.tryAgain")} className="m-4" />
    ) : filteredOut ? (
      noMatches
    ) : allItems.length > 0 ? (
      <>
        {items.filteredRows.map((item) => (
          <div key={item.id} className="grid grid-cols-5 p-3" data-testid={`row-stock-item-${item.id}`}>
            <div className="col-span-2 font-medium">
              <span className="text-muted-foreground text-sm me-2">[{item.code}]</span>
              {item.name}
            </div>
            <div className="text-end font-mono text-sm">{formatStockBalance(item.closing.quantity)}</div>
            <div className="text-end font-mono text-sm">{formatAmount(item.closing.rate)}</div>
            <div className="text-end font-mono text-sm">{formatAmount(item.closing.value)}</div>
          </div>
        ))}
      </>
    ) : (
      <EmptyState title={t("stock.closeDetail.empty")} className="m-4" />
    );

  const emptyItems = filteredOut ? noMatches : <EmptyState title={t("stock.closeDetail.empty")} />;

  return (
    <div className="space-y-6 sm:p-6">
      {renderPageHeader(groupName, handleBack, selectedCompany, data)}

      {allItems.length > 0 && (
        <ColumnFilterToolbar testId="closing-stock-items-filters" label={t("stock.closeDetail.filters")}>
          {closingColumns.fields.map((field) => (
            <span key={field}>{items.render(field, "desktop")}</span>
          ))}
        </ColumnFilterToolbar>
      )}
      {items.active && (
        <FilteredNote
          shown={items.filteredRows.length}
          total={allItems.length}
          clear={items.clear}
          testId="closing-stock-items-filtered"
        />
      )}

      {isPhone ? (
        <div className="space-y-3" data-testid="closing-stock-detail-phone">
          {data?.totals && (
            <ErpMobileSummaryGrid
              items={[
                { label: t("stock-summary.quantity"), value: `${formatFixed(data.totals.quantity)} BL` },
                { label: t("stock-summary.value"), value: formatAmount(data.totals.value) },
              ]}
            />
          )}
          {isLoading ? (
            <ClosingStockSkeleton />
          ) : isError && !data ? (
            <ErrorState onAction={() => void refetch()} actionLabel={t("stock-summary.tryAgain")} />
          ) : (
            <ErpMobileRecordList isEmpty={!items.filteredRows.length} empty={emptyItems}>
              {items.filteredRows.map((item) => (
                <ErpMobileRecordCard
                  key={item.id}
                  data-testid={`card-stock-item-${item.id}`}
                  title={item.name}
                  subtitle={item.code}
                  value={formatAmount(item.closing.value)}
                  fields={[
                    {
                      label: t("stock-summary.quantity"),
                      value: formatStockBalance(item.closing.quantity) || "—",
                      numeric: true,
                    },
                    { label: t("stock-summary.rate"), value: formatAmount(item.closing.rate), numeric: true },
                  ]}
                />
              ))}
            </ErpMobileRecordList>
          )}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            {renderClosingStockDetailDiv()}

            <div className="divide-y min-w-[420px]">{renderDesktopRows()}</div>

            {data?.totals && <ClosingStockTotals totals={data.totals} formatAmount={formatAmount} />}
          </div>
        </Card>
      )}
    </div>
  );
}

function ClosingStockSkeleton() {
  return (
    <div className="space-y-2">
      {[1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-20 w-full" />
      ))}
    </div>
  );
}

function renderPageHeader(
  groupName: string,
  handleBack: () => void,
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  data: ClosingStockDetailData | undefined
) {
  return (
    <PageHeader
      title={groupName}
      icon={<Package className="h-5 w-5" />}
      onBack={handleBack}
      meta={
        <span>
          <StockSummaryMessage k="stock.closeDetail.closingStockItems" params={{ name: selectedCompany?.name }} />
        </span>
      }
    >
      <RowsExportMenu
        title={stockSummaryText("stock.closeDetail.closingStock", { groupName })}
        sheetName={stockSummaryText("stock-summary.closingStock")}
        rows={data?.items ?? []}
        columns={[
          { header: stockSummaryText("stock-summary.code"), value: (item) => item.code },
          { header: stockSummaryText("stock-summary.itemName"), value: (item) => item.name },
          {
            header: stockSummaryText("stock-summary.quantityBl"),
            value: (item) => item.closing.quantity || null,
            type: "number",
          },
          { header: stockSummaryText("stock-summary.rate"), value: (item) => item.closing.rate, type: "number" },
          { header: stockSummaryText("stock-summary.value"), value: (item) => item.closing.value, type: "number" },
        ]}
        footer={data?.totals ? ["Total", null, data.totals.quantity, data.totals.rate, data.totals.value] : undefined}
        resource="erp.inventory"
      />
    </PageHeader>
  );
}

function renderClosingStockDetailDiv() {
  return (
    <div className="bg-primary text-primary-foreground min-w-[420px]">
      <div className="grid grid-cols-5 p-3 font-semibold text-sm">
        <div className="col-span-2">
          <StockSummaryMessage k="stock.closeDetail.itemName" />
        </div>
        <div className="col-span-3 text-center border-s border-primary-foreground/30">
          <StockSummaryMessage k="stock.closeDetail.closingBalance" />
        </div>
      </div>
      <div className="grid grid-cols-5 px-3 pb-2 text-xs">
        <div className="col-span-2"></div>
        <div className="text-end">
          <StockSummaryMessage k="stock.closeDetail.quantity" />
        </div>
        <div className="text-end">
          <StockSummaryMessage k="stock.closeDetail.rate" />
        </div>
        <div className="text-end">
          <StockSummaryMessage k="stock.closeDetail.value" />
        </div>
      </div>
    </div>
  );
}

function ClosingStockTotals({
  totals,
  formatAmount,
}: {
  totals: ClosingStockDetailData["totals"];
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
}) {
  const { t } = useModuleTranslation(stockSummaryCatalog);
  return (
    <div className="bg-muted/50 border-t-2 border-primary min-w-[420px]">
      <div className="grid grid-cols-5 p-3 font-bold">
        <div className="col-span-2">{t("stock.closeDetail.total")}</div>
        <div className="text-end font-mono">{formatFixed(totals.quantity)} BL</div>
        <div className="text-end font-mono">{formatAmount(totals.rate)}</div>
        <div className="text-end font-mono">{formatAmount(totals.value)}</div>
      </div>
    </div>
  );
}

function useClosingStockDetail() {
  const { t } = useModuleTranslation(stockSummaryCatalog);

  const params = useParams<{ groupId: string }>();
  const handleBack = useBackToParent();
  useEscapeToParent();
  const searchString = useSearch();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  const isPhone = useErpPhoneLayout();

  const groupName = new URLSearchParams(searchString).get("name") || "Stock Group";
  const groupId = params.groupId;

  const { data, isLoading, isError, refetch } = useQuery<ClosingStockDetailData>({
    queryKey: ["/api/reports/closing-stock-summary", groupId, "items", selectedCompany?.id],
    queryFn: async () => {
      const response = await apiRequest("GET", `/api/reports/closing-stock-summary/${groupId}/items`);
      return response.json();
    },
    enabled: !!selectedCompany?.id && !!groupId,
  });
  const allItems = data?.items ?? [];
  const items = useLoadedTableColumnMenus(
    allItems,
    closingColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, groupId]),
    "closing-stock-items"
  );
  const filteredOut = items.active && allItems.length > 0 && items.filteredRows.length === 0;
  return {
    t,
    groupName,
    handleBack,
    selectedCompany,
    data,
    allItems,
    items,
    filteredOut,
    isPhone,
    formatAmount,
    isLoading,
    isError,
    refetch,
  };
}
