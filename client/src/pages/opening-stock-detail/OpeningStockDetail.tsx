import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Dialog } from "@/components/ui/dialog";
import { Package, Search } from "lucide-react";
import { formatNumber, formatQty } from "./OpeningStockDetailHelpers";
import { useOpeningStockDetailState } from "./useOpeningStockDetailState";
import { OpeningStockDetailDialogContent } from "./OpeningStockDetailDialogContent";
import { activationProps } from "@/lib/keyboardActivation";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ErpMobileRecordCard, ErpMobileRecordList, ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import { useParams } from "wouter";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { openingClosingColumns } from "@/pages/stock-ledger/stockBalanceColumnHeaders";
import { ColumnFilterToolbar, FilteredNote } from "@/pages/stock-ledger/columnFilterParts";

export default function OpeningStockDetail() {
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
  const emptyItems = filteredOut ? noMatches : <EmptyState title="No items in this stock group." />;

  return (
    <div className="space-y-6 sm:p-6">
      <PageHeader
        title="Stock Group Summary"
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
        <ColumnFilterToolbar testId="opening-stock-items-filters" label="Opening stock item column filters">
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
        <div className="space-y-3" data-testid="opening-stock-detail-phone">
          {data?.grandTotal && (
            <ErpMobileSummaryGrid
              items={[
                { label: "Opening qty", value: `${formatNumber(data.grandTotal.opening.quantity)} BL` },
                { label: "Opening value", value: formatAmount(data.grandTotal.opening.value) },
                { label: "Closing qty", value: `${formatNumber(data.grandTotal.closing.quantity)} BL` },
                { label: "Closing value", value: formatAmount(data.grandTotal.closing.value) },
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
            <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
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
                    { label: "Opening qty", value: formatQty(item.opening.quantity, item.uom), numeric: true },
                    { label: "Closing qty", value: formatQty(item.closing.quantity, item.uom), numeric: true },
                    { label: "Opening rate", value: formatNumber(item.opening.rate), numeric: true },
                    { label: "Closing rate", value: formatNumber(item.closing.rate), numeric: true },
                    {
                      label: "Opening value",
                      value: item.opening.value === 0 ? "—" : formatAmount(item.opening.value),
                      numeric: true,
                    },
                    {
                      label: "Closing value",
                      value: item.closing.value === 0 ? "—" : formatAmount(item.closing.value),
                      numeric: true,
                    },
                  ]}
                />
              ))}
            </ErpMobileRecordList>
          )}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            {/* Header */}
            {renderOpeningStockDetailDiv()}

            {/* Body */}
            <div className="divide-y min-w-[560px]">
              {isLoading ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : isError && !data ? (
                <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="m-4" />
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
                      <div className="text-end font-mono text-sm">{formatQty(item.opening.quantity, item.uom)}</div>
                      <div className="text-end font-mono text-sm">{formatNumber(item.opening.rate)}</div>
                      <div className="text-end font-mono text-sm">
                        {item.opening.value === 0 ? "" : formatAmount(item.opening.value)}
                      </div>
                      {/* Closing Balance */}
                      <div className="text-end font-mono text-sm border-s ps-2">
                        {formatQty(item.closing.quantity, item.uom)}
                      </div>
                      <div className="text-end font-mono text-sm">{formatNumber(item.closing.rate)}</div>
                      <div className="text-end font-mono text-sm">
                        {item.closing.value === 0 ? "" : formatAmount(item.closing.value)}
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <EmptyState title="No items in this stock group." className="m-4" />
              )}
            </div>

            {/* Grand Total */}
            {data?.grandTotal && (
              <div className="bg-muted/50 border-t-2 border-primary min-w-[560px]">
                <div className="grid grid-cols-7 p-3 font-bold">
                  <div>{uiLabel("grandTotal")}</div>
                  {/* Opening Total */}
                  <div className="text-end font-mono">{formatNumber(data.grandTotal.opening.quantity)} BL</div>
                  <div className="text-end font-mono">{formatNumber(openingRate)}</div>
                  <div className="text-end font-mono">{formatAmount(data.grandTotal.opening.value)}</div>
                  {/* Closing Total */}
                  <div className="text-end font-mono border-s ps-2">
                    {formatNumber(data.grandTotal.closing.quantity)} BL
                  </div>
                  <div className="text-end font-mono">{formatNumber(closingRate)}</div>
                  <div className="text-end font-mono">{formatAmount(data.grandTotal.closing.value)}</div>
                </div>
              </div>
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

function renderRowsExportMenu(
  data: ReturnType<typeof useOpeningStockDetailState>["data"],
  groupName: string,
  openingRate: number,
  closingRate: number
) {
  return (
    <RowsExportMenu
      title={`Opening Stock ${data?.stockGroup?.name || groupName}`}
      sheetName="Opening Stock"
      rows={data?.items ?? []}
      columns={[
        { header: "Particulars", value: (item) => item.name },
        { header: "Unit", value: (item) => item.uom },
        { header: "Opening Quantity", value: (item) => item.opening.quantity || null, type: "number" },
        { header: "Opening Rate", value: (item) => item.opening.rate, type: "number" },
        { header: "Opening Value", value: (item) => item.opening.value || null, type: "number" },
        { header: "Closing Quantity", value: (item) => item.closing.quantity || null, type: "number" },
        { header: "Closing Rate", value: (item) => item.closing.rate, type: "number" },
        { header: "Closing Value", value: (item) => item.closing.value || null, type: "number" },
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
