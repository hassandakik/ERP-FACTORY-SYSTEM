import { formatFixed } from "@/lib/format";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Dialog } from "@/components/ui/dialog";
import { Package, Search } from "lucide-react";
import { formatStockBalance } from "@/lib/format/numbers";
import type { StockGroupItemsData } from "./OpeningStockDetailHelpers";
import { useOpeningStockDetailState } from "./useOpeningStockDetailState";
import { OpeningStockDetailDialogContent } from "./OpeningStockDetailDialogContent";
import { activationProps } from "@/lib/keyboardActivation";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ErpMobileRecordCard, ErpMobileRecordList, ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import { useParams } from "wouter";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { openingClosingColumns } from "@/pages/stock-ledger/stockBalanceColumnHeaders";
import { ColumnFilterToolbar, FilteredNote } from "@/pages/stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockSummaryCatalog, stockSummaryText } from "@/i18n/catalog/stock-summary";
import { type Currency } from "@/contexts/CurrencyContextValueProvider";

export default function OpeningStockDetail() {
  const { t } = useModuleTranslation(stockSummaryCatalog);
  const {
    navigate,
    selectedCompany,
    formatAmount,
    selectedItemId,
    setSelectedItemId,
    groupName,
    data,
    isLoading,
    isError,
    refetch,
    debugLoading,
    debugData,
    openingRate,
    closingRate,
    handleItemClick,
    selectedItem,
  } = useOpeningStockDetailState();
  const isPhone = useErpPhoneLayout();
  const { groupId } = useParams<{ groupId: string }>();
  const allItems = data?.items ?? [];
  const items = useLoadedTableColumnMenus(
    allItems,
    openingClosingColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, groupId]),
    "opening-stock-items"
  );
  const filteredOut = items.active && allItems.length > 0 && items.filteredRows.length === 0;
  const noMatches = <p className="p-6 text-center text-sm text-muted-foreground">{uiLabel("noRowsMatchFilters")}</p>;
  const emptyItems = filteredOut ? noMatches : <EmptyState title={t("stock-summary.noItemsInThis")} />;
  const renderStockRows = () =>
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
          <div
            key={item.id}
            className="grid grid-cols-7 p-3 cursor-pointer hover-elevate"
            {...activationProps(() => handleItemClick(item.id))}
            data-testid={`row-stock-item-${item.id}`}
          >
            <div className="font-medium truncate flex items-center gap-1" title={item.name}>
              <Search className="h-3 w-3 text-muted-foreground" />
              {item.name}
            </div>
            {/* Opening Balance */}
            <div className="text-end font-mono text-sm">{formatStockBalance(item.opening.quantity, item.uom)}</div>
            <div className="text-end font-mono text-sm">{formatFixed(item.opening.rate)}</div>
            <div className="text-end font-mono text-sm">
              {item.opening.value === 0 ? "" : formatAmount(item.opening.value)}
            </div>
            {/* Closing Balance */}
            <div className="text-end font-mono text-sm border-s ps-2">
              {formatStockBalance(item.closing.quantity, item.uom)}
            </div>
            <div className="text-end font-mono text-sm">{formatFixed(item.closing.rate)}</div>
            <div className="text-end font-mono text-sm">
              {item.closing.value === 0 ? "" : formatAmount(item.closing.value)}
            </div>
          </div>
        ))}
      </>
    ) : (
      <EmptyState title={t("stock-summary.noItemsInThis")} className="m-4" />
    );
  const renderErpMobileSummaryGrid = () => (
    <div className="space-y-3" data-testid="opening-stock-detail-phone">
      {data?.grandTotal && (
        <ErpMobileSummaryGrid
          items={[
            { label: t("stock-summary.openingQty"), value: `${formatFixed(data.grandTotal.opening.quantity)} BL` },
            { label: t("stock-summary.openingValue2"), value: formatAmount(data.grandTotal.opening.value) },
            { label: t("stock-summary.closingQty"), value: `${formatFixed(data.grandTotal.closing.quantity)} BL` },
            { label: t("stock-summary.closingValue2"), value: formatAmount(data.grandTotal.closing.value) },
          ]}
        />
      )}
      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : isError && !data ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("stock-summary.tryAgain")} />
      ) : (
        <ErpMobileRecordList isEmpty={!items.filteredRows.length} empty={emptyItems}>
          {items.filteredRows.map((item) => (
            <ErpMobileRecordCard
              key={item.id}
              data-testid={`card-stock-item-${item.id}`}
              title={item.name}
              value={item.closing.value === 0 ? undefined : formatAmount(item.closing.value)}
              onOpen={() => handleItemClick(item.id)}
              openLabel={item.name}
              fields={[
                {
                  label: t("stock-summary.openingQty"),
                  value: formatStockBalance(item.opening.quantity, item.uom),
                  numeric: true,
                },
                {
                  label: t("stock-summary.closingQty"),
                  value: formatStockBalance(item.closing.quantity, item.uom),
                  numeric: true,
                },
                { label: t("stock-summary.openingRate2"), value: formatFixed(item.opening.rate), numeric: true },
                { label: t("stock-summary.closingRate2"), value: formatFixed(item.closing.rate), numeric: true },
                {
                  label: t("stock-summary.openingValue2"),
                  value: item.opening.value === 0 ? "—" : formatAmount(item.opening.value),
                  numeric: true,
                },
                {
                  label: t("stock-summary.closingValue2"),
                  value: item.closing.value === 0 ? "—" : formatAmount(item.closing.value),
                  numeric: true,
                },
              ]}
            />
          ))}
        </ErpMobileRecordList>
      )}
    </div>
  );
  return (
    <div className="space-y-6 sm:p-6">
      <PageHeader
        title={t("stock-summary.stockGroupSummary")}
        icon={<Package className="h-5 w-5" />}
        onBack={() => navigate("/opening-stock")}
        meta={
          <span>
            {data?.stockGroup?.name || groupName} - {selectedCompany?.name}
          </span>
        }
      >
        {renderRowsExportMenu(data, groupName, openingRate, closingRate)}
      </PageHeader>

      {allItems.length > 0 && (
        <ColumnFilterToolbar testId="opening-stock-items-filters" label={t("stock-summary.openingStockItemColumn")}>
          {openingClosingColumns.fields.map((field) => (
            <span key={field}>{items.render(field, "desktop")}</span>
          ))}
        </ColumnFilterToolbar>
      )}
      {items.active && (
        <FilteredNote
          shown={items.filteredRows.length}
          total={allItems.length}
          clear={items.clear}
          testId="opening-stock-items-filtered"
        />
      )}
      {isPhone ? (
        renderErpMobileSummaryGrid()
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            {/* Header */}
            {renderOpeningStockDetailDiv()}

            {/* Body */}
            <div className="divide-y min-w-[560px]">{renderStockRows()}</div>

            {/* Grand Total */}
            {data?.grandTotal && (
              <GrandTotals
                data={data}
                openingRate={openingRate}
                formatAmount={formatAmount}
                closingRate={closingRate}
              />
            )}
          </div>
        </Card>
      )}

      {/* Debug Dialog */}
      <Dialog open={!!selectedItemId} onOpenChange={(open) => !open && setSelectedItemId(null)}>
        <OpeningStockDetailDialogContent
          debugData={debugData}
          debugLoading={debugLoading}
          formatAmount={formatAmount}
          selectedItem={selectedItem}
        />
      </Dialog>
    </div>
  );
}

function GrandTotals({
  data,
  openingRate,
  formatAmount,
  closingRate,
}: {
  data: StockGroupItemsData;
  openingRate: number;
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
  closingRate: number;
}) {
  return (
    <div className="bg-muted/50 border-t-2 border-primary min-w-[560px]">
      <div className="grid grid-cols-7 p-3 font-bold">
        <div>{uiLabel("grandTotal")}</div>
        {/* Opening Total */}
        <div className="text-end font-mono">{formatFixed(data.grandTotal.opening.quantity)} BL</div>
        <div className="text-end font-mono">{formatFixed(openingRate)}</div>
        <div className="text-end font-mono">{formatAmount(data.grandTotal.opening.value)}</div>
        {/* Closing Total */}
        <div className="text-end font-mono border-s ps-2">{formatFixed(data.grandTotal.closing.quantity)} BL</div>
        <div className="text-end font-mono">{formatFixed(closingRate)}</div>
        <div className="text-end font-mono">{formatAmount(data.grandTotal.closing.value)}</div>
      </div>
    </div>
  );
}

function renderRowsExportMenu(
  data: ReturnType<typeof useOpeningStockDetailState>["data"],
  groupName: string,
  openingRate: number,
  closingRate: number
) {
  return (
    <RowsExportMenu
      title={stockSummaryText("stock-summary.openingStock", { name: data?.stockGroup?.name || groupName })}
      sheetName={stockSummaryText("stock-summary.openingStock2")}
      rows={data?.items ?? []}
      columns={[
        { header: stockSummaryText("stock-summary.particulars"), value: (item) => item.name },
        { header: stockSummaryText("stock-summary.unit"), value: (item) => item.uom },
        {
          header: stockSummaryText("stock-summary.openingQuantity"),
          value: (item) => item.opening.quantity || null,
          type: "number",
        },
        { header: stockSummaryText("stock-summary.openingRate"), value: (item) => item.opening.rate, type: "number" },
        {
          header: stockSummaryText("stock-summary.openingValue"),
          value: (item) => item.opening.value || null,
          type: "number",
        },
        {
          header: stockSummaryText("stock-summary.closingQuantity"),
          value: (item) => item.closing.quantity || null,
          type: "number",
        },
        { header: stockSummaryText("stock-summary.closingRate"), value: (item) => item.closing.rate, type: "number" },
        {
          header: stockSummaryText("stock-summary.closingValue"),
          value: (item) => item.closing.value || null,
          type: "number",
        },
      ]}
      footer={
        data?.grandTotal
          ? [
              "Grand Total",
              "BL",
              data.grandTotal.opening.quantity,
              openingRate,
              data.grandTotal.opening.value,
              data.grandTotal.closing.quantity,
              closingRate,
              data.grandTotal.closing.value,
            ]
          : undefined
      }
      resource="erp.inventory"
    />
  );
}

function renderOpeningStockDetailDiv() {
  return (
    <div className="bg-primary text-primary-foreground min-w-[560px]">
      <div className="grid grid-cols-7 p-3 font-semibold text-sm">
        <div className="col-span-1">{uiLabel("particulars")}</div>
        <div className="col-span-3 text-center border-s border-primary-foreground/30">{uiLabel("openingBalance")}</div>
        <div className="col-span-3 text-center border-s border-primary-foreground/30">{uiLabel("closingBalance")}</div>
      </div>
      <div className="grid grid-cols-7 px-3 pb-2 text-xs">
        <div></div>
        <div className="text-end">{uiLabel("quantity")}</div>
        <div className="text-end">{uiLabel("rate")}</div>
        <div className="text-end">{uiLabel("value")}</div>
        <div className="text-end border-s border-primary-foreground/30 ps-2">{uiLabel("quantity")}</div>
        <div className="text-end">{uiLabel("rate")}</div>
        <div className="text-end">{uiLabel("value")}</div>
      </div>
    </div>
  );
}
