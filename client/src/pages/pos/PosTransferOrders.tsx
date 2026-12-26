import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { CheckCircle2, X, Clock, Package2, CalendarIcon, Plus, ClipboardList, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import "@/styles/palette/pos.css";
import "@/styles/pos-orders-premium.css";

import type { PosTransferOrdersProps } from "./postransferorders/types";
import { formatDate } from "./postransferorders/utils";
import { TransferOrderDetail } from "./postransferorders/components/TransferOrderDetail";
import { CreateTransferDialog } from "./postransferorders/components/CreateTransferDialog";
import { ViewTransferDialog } from "./postransferorders/components/ViewTransferDialog";
import { TransferStatusFilter } from "./postransferorders/components/TransferStatusFilter";
import { PosTransferApprovalQueue } from "./postransferorders/components/PosTransferApprovalQueue";
import { SearchField } from "@/components/ui/search-field";
import { usePosTransferOrdersState } from "./usePosTransferOrdersState";
import { PosTransferOrdersContent } from "./PosTransferOrdersContent";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { TransferSummary } from "./postransferorders/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

import { type Dispatch, type SetStateAction } from "react";

const transferStatus = (row: TransferSummary) => posText(row.inventoryApplied ? "pos.applied" : "pos.pending");

const transferColumns = defineLoadedTableColumns(
  ["voucher", "date", "status", "from", "to", "items"] as const,
  {
    get voucher() {
      return posText("pos.voucher");
    },
    get date() {
      return posText("pos.date");
    },
    get status() {
      return posText("pos.status");
    },
    get from() {
      return posText("pos.from");
    },
    get to() {
      return posText("pos.to");
    },
    get items() {
      return posText("pos.items");
    },
  },
  { voucher: "text", date: "date", status: "text", from: "text", to: "text", items: "number" },
  {
    voucher: (row: TransferSummary) => row.voucherNumber,
    date: (row: TransferSummary) => row.voucherDate,
    status: transferStatus,
    from: (row: TransferSummary) => row.sourceLocationName,
    to: (row: TransferSummary) => row.destinationLocationName,
    items: (row: TransferSummary) => String(row.itemCount),
  }
);

export default function PosTransferOrders({ posUser }: PosTransferOrdersProps) {
  const { t, tNode } = useModuleTranslation(posCatalog);
  const isPhone = useErpPhoneLayout();

  const {
    editVoucherId,
    setEditVoucherId,
    viewVoucherId,
    setViewVoucherId,
    viewDialogOpen,
    setViewDialogOpen,
    setCreateOpen,
    createOpen,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    dateFilter,
    setDateFilter,
    myLocations,
    isLoading,
    isError,
    allTransfers,
    refetch,
    transfers,
    openView,
    clearFilters,
    hasFilters,
    appliedCount,
    pendingCount,
  } = usePosTransferOrdersState();
  const transferHeaders = useLoadedTableColumnMenus(
    transfers,
    transferColumns,
    JSON.stringify([dateFilter, search, statusFilter, myLocations.map((location) => location.id).sort()]),
    "pos-transfer-orders"
  );
  const displayedTransfers = transferHeaders.filteredRows;

  if (editVoucherId !== null) {
    return (
      <div className="flex min-h-0 flex-col">
        <TransferOrderDetail voucherId={editVoucherId} posUser={posUser} onBack={() => setEditVoucherId(null)} />
      </div>
    );
  }

  const renderPosTransferOrdersContent = () =>
    isLoading ? (
      <div className="space-y-3">
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Skeleton className="h-3 w-3 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-36 max-w-full" />
                <Skeleton className="h-3 w-52 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-11 w-full sm:w-24" />
          </div>
        ))}
      </div>
    ) : isError && allTransfers.length === 0 ? (
      <ErrorState onAction={() => void refetch()} actionLabel={t("pos.tryAgain")} className="rounded-2xl py-14" />
    ) : transfers.length === 0 ? (
      <EmptyState
        className="pos-orders-empty rounded-2xl py-14"
        data-testid="text-empty"
        icon={Package2}
        title={t("pos.posTransferOrders.noTransferOrdersFound")}
        description={hasFilters ? t("pos.tryClearingYourFilters") : undefined}
      />
    ) : displayedTransfers.length === 0 ? (
      <EmptyState
        className="pos-orders-empty rounded-2xl py-14"
        data-testid="text-column-empty"
        icon={Package2}
        title={t("pos.posTransferOrders.noTransferOrdersMatchTheseColumn")}
      />
    ) : (
      <PosTransferOrdersContent
        openView={openView}
        setEditVoucherId={setEditVoucherId}
        transfers={displayedTransfers}
      />
    );
  return (
    <section className="pos-orders-page min-w-0 max-w-full space-y-4" data-pos-transfer-orders="true">
      <div className="pos-orders-hero">
        <PageHeader
          title={t("pos.posTransferOrders.orders")}
          subtitle={t("pos.reviewAndAdjustQuantities")}
          icon={<ClipboardList className="h-5 w-5" />}
          showBackButton={false}
        >
          {myLocations.length > 1 && (
            <Button
              className="pos-orders-new-button min-h-11 w-full gap-1.5 sm:w-auto"
              onClick={() => setCreateOpen(true)}
              data-testid="button-new-transfer"
            >
              <Plus className="me-1.5 h-4 w-4" />
              {t("pos.posTransferOrders.newTransfer")}
            </Button>
          )}
        </PageHeader>
        <div className="pos-orders-stats" aria-label={t("pos.posTransferOrders.orderSummary")}>
          <div className="pos-orders-stat pos-orders-stat-total" data-testid="pos-orders-total">
            <span className="pos-orders-stat-icon">
              <ShoppingCart className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="pos-orders-stat-copy">
              <span className="pos-orders-stat-label">{t("pos.posTransferOrders.totalOrders")}</span>
              <strong className="pos-orders-stat-value tabular-nums">{isLoading ? "—" : transfers.length}</strong>
            </span>
          </div>
          <div className="pos-orders-stat pos-orders-stat-applied" data-testid="pos-orders-applied">
            <span className="pos-orders-stat-icon">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="pos-orders-stat-copy">
              <span className="pos-orders-stat-label">{t("pos.posTransferOrders.applied")}</span>
              <strong className="pos-orders-stat-value tabular-nums">{isLoading ? "—" : appliedCount}</strong>
            </span>
          </div>
          <div className="pos-orders-stat pos-orders-stat-pending" data-testid="pos-orders-pending">
            <span className="pos-orders-stat-icon">
              <Clock className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="pos-orders-stat-copy">
              <span className="pos-orders-stat-label">{t("pos.posTransferOrders.pending")}</span>
              <strong className="pos-orders-stat-value tabular-nums">{isLoading ? "—" : pendingCount}</strong>
            </span>
          </div>
        </div>
      </div>

      <PosTransferApprovalQueue />

      <div
        role="search"
        aria-label={t("pos.posTransferOrders.transferOrderFilters")}
        className="pos-orders-filters grid min-w-0 grid-cols-1 gap-3 rounded-2xl border p-3 sm:grid-cols-2 lg:grid-cols-[10rem_9rem_minmax(12rem,1fr)_auto] lg:items-end"
      >
        <TransferDateFilter dateFilter={dateFilter} setDateFilter={setDateFilter} />

        <TransferStatusFilter value={statusFilter} onChange={setStatusFilter} />

        <div className="min-w-0 space-y-1 sm:col-span-2 lg:col-span-1">
          <label htmlFor="pos-transfer-list-search" className="text-xs font-medium text-muted-foreground">
            {t("pos.posTransferOrders.search")}
          </label>
          <SearchField
            id="pos-transfer-list-search"
            placeholder={t("pos.posTransferOrders.voucherNumberOrItem")}
            value={search}
            onValueChange={setSearch}
            className="pos-orders-control min-h-11 text-base sm:min-h-11 lg:min-h-10 lg:text-sm"
            data-testid="input-list-search"
          />
        </div>

        <Button
          variant="outline"
          onClick={clearFilters}
          disabled={!hasFilters}
          className="pos-orders-clear min-h-11 w-full gap-1.5 sm:col-span-2 lg:col-span-1 lg:min-h-10 lg:w-auto"
          data-testid="button-clear-filters"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          {t("pos.posTransferOrders.clear")}
        </Button>
      </div>

      <div className="pos-orders-list-heading flex items-center justify-between px-1">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {isLoading
            ? t("pos.loading")
            : `${displayedTransfers.length} ${displayedTransfers.length === 1 ? "order" : "orders"}`}
        </span>
        <RowsExportMenu
          title={t("pos.posTransferOrders.transferOrders")}
          period={{ from: dateFilter, to: dateFilter }}
          rows={displayedTransfers}
          columns={[
            { header: t("pos.voucher"), value: (transfer) => transfer.voucherNumber },
            { header: t("pos.date"), value: (transfer) => formatDate(transfer.voucherDate) },
            { header: t("pos.status"), value: transferStatus },
            { header: t("pos.from"), value: (transfer) => transfer.sourceLocationName },
            { header: t("pos.to"), value: (transfer) => transfer.destinationLocationName },
            { header: t("pos.items"), value: (transfer) => transfer.itemCount, type: "number" },
          ]}
          resource="retail.transfers"
          data-testid="button-export-transfer-orders"
        />
      </div>

      {!isLoading && !isError && transfers.length > 0 && (
        <div className="space-y-2 rounded-xl border p-2">
          {transferHeaders.active && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                {tNode("pos.posTransferOrders.showingOfToolbarMatchedOrdersSummary", {
                  count: displayedTransfers.length,
                  count2: transfers.length,
                })}
              </span>
              <button type="button" className="underline" onClick={transferHeaders.clear}>
                {t("pos.posTransferOrders.clearColumnFilters")}
              </button>
            </div>
          )}
          <div
            className="flex min-w-0 flex-wrap gap-2"
            role="region"
            aria-label={t("pos.posTransferOrders.transferOrderColumnFilters")}
          >
            {transferColumns.fields.map((field) => transferHeaders.render(field, isPhone ? "mobile" : "desktop"))}
          </div>
        </div>
      )}
      {renderPosTransferOrdersContent()}

      <ViewTransferDialog
        voucherId={viewVoucherId}
        open={viewDialogOpen}
        onClose={() => {
          setViewDialogOpen(false);
          setViewVoucherId(null);
        }}
      />

      <CreateTransferDialog open={createOpen} onClose={() => setCreateOpen(false)} myLocations={myLocations} />
    </section>
  );
}

function TransferDateFilter({
  dateFilter,
  setDateFilter,
}: {
  dateFilter: string;
  setDateFilter: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor="pos-transfer-date-filter" className="text-xs font-medium text-muted-foreground">
        {t("pos.posTransferOrders.date")}
      </label>
      <div className="relative min-w-0">
        <CalendarIcon className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <BrowseDateNavigation value={dateFilter} onChange={setDateFilter} scopeKey="pos-transfer-filter">
          <input
            id="pos-transfer-date-filter"
            type="date"
            value={dateFilter}
            onChange={(event) => setDateFilter(event.target.value)}
            className="pos-orders-control min-h-11 w-full min-w-0 rounded-lg border bg-background ps-10 pe-2 text-base outline-hidden focus:ring-2 focus:ring-ring lg:min-h-10 lg:text-sm"
            data-testid="input-date-filter"
          />
        </BrowseDateNavigation>
      </div>
    </div>
  );
}
