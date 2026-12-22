import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { X, ArrowLeftRight, DollarSign, Clock } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { ErpListFilters } from "@/erp-core";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import {
  StockTransfersDialogSection,
  useStockTransfersState,
  type StockTransferRow,
  type StockTransfersProps,
} from "./useStockTransfersState";
import { StockTransfersContent } from "./StockTransfersContent";
import { StockTransferColumnFilter } from "./StockTransferColumnFilter";
import { stockTransferFields } from "@shared/stockTransferHeaders";

export default function StockTransfers(props: StockTransfersProps) {
  const state = useStockTransfersState(props);

  const exportColumns: RowsExportColumn<StockTransferRow>[] = [
    ...(state.hideVoucherNotes ? [] : [{ header: "Voucher", value: (t: StockTransferRow) => t.voucherNumber }]),
    { header: "Date", value: (t) => state.formatVoucherDate(t.voucherDate) },
    { header: "From", value: (t) => t.sourceLocationName },
    { header: "To", value: (t) => t.destinationLocationName },
    { header: "Items", value: (t) => (t.stockItemNames ?? []).join(", ") },
    { header: "Total", value: (t) => t.totalAmount, type: "number" },
    { header: "Status", value: (t) => (t.inventoryApplied ? "Applied" : "Pending") },
    ...(state.hideVoucherNotes ? [] : [{ header: "Notes", value: (t: StockTransferRow) => t.notes }]),
  ];

  const emptyDescription = () =>
    state.headerFilters
      ? "Clear or adjust the column filters."
      : state.search
        ? "Try adjusting your search or date range"
        : "No stock transfers in the selected period";
  const renderStockTransfersContent = () => state.isLoading ? (
      renderStockTransfersDiv()
    ) : state.isError && state.transfers.length === 0 ? (
      <ErrorState onAction={() => void state.refetch()} actionLabel="Try again" className="py-16" />
    ) : state.filtered.length === 0 ? (
      <EmptyState
        icon={ArrowLeftRight}
        title="No transfers found"
        description={emptyDescription()}
        className="py-16"
      />
    ) : (
      <StockTransfersContent
        filtered={state.filtered}
        formatAmount={state.formatAmount}
        formatVoucherDate={state.formatVoucherDate}
        hideVoucherNotes={state.hideVoucherNotes}
        openVoucher={state.openVoucher}
        recordChanges={state.recordChanges}
        selectedCompany={state.selectedCompany}
        startEdit={state.startEdit}
      />
    );
  return (
    <div className="p-4 md:p-6 space-y-5 w-full">
      <PageHeader
        title="Stock Transfers"
        subtitle="All stock movement vouchers between locations"
        icon={<ArrowLeftRight className="h-5 w-5" />}
      >
        <RowsExportMenu
          title="Stock Transfers"
          rows={state.filtered}
          columns={exportColumns}
          resource="erp.stock_transfers"
          period={{ from: state.period.fromDate ?? "", to: state.period.toDate ?? "" }}
        />
      </PageHeader>

      {/* Stats pill bar */}
      <div className="flex flex-wrap gap-3">
        <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
          <ArrowLeftRight className="h-4 w-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground leading-none mb-0.5">Transfers</p>
            {state.isLoading ? (
              <Skeleton className="h-5 w-10 mt-0.5" />
            ) : (
              <p className="text-lg font-semibold leading-none">{state.transfers.length}</p>
            )}
          </div>
        </div>
        <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
          <DollarSign className="h-4 w-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground leading-none mb-0.5">Total Value</p>
            {state.isLoading ? (
              <Skeleton className="h-5 w-20 mt-0.5" />
            ) : (
              <p className="text-lg font-semibold leading-none font-mono">{state.formatAmount(state.totalValue)}</p>
            )}
          </div>
        </div>
        <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
          <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground leading-none mb-0.5">Pending</p>
            {state.isLoading ? (
              <Skeleton className="h-5 w-10 mt-0.5" />
            ) : (
              <p className="text-lg font-semibold leading-none">{state.pendingCount}</p>
            )}
          </div>
        </div>
      </div>

      <ErpListFilters
        search={state.search}
        onSearchChange={(value) => state.setFilter("search", value)}
        searchPlaceholder="Search by voucher, location, notes…"
        searchTestId="input-search"
        filters={
          <ReportPeriodFilter
            active={!state.editingTransfer}
            jumpMode="day"
            value={state.period}
            onChange={(next) => state.setFilter("period", next)}
          />
        }
        actions={
          state.hasActiveFilters ? (
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={state.resetFilters}
              data-testid="button-reset-filters"
            >
              <X className="me-2 h-4 w-4" />
              Reset filters
            </Button>
          ) : undefined
        }
      />

      <div
        className="flex flex-wrap gap-1 rounded-lg border bg-card p-2"
        role="toolbar"
        aria-label="Stock transfer column controls"
      >
        {stockTransferFields
          .filter((field) => !(state.hideVoucherNotes && (field === "voucher" || field === "notes")))
          .map((field) => (
            <StockTransferColumnFilter key={field} state={state} field={field} />
          ))}
      </div>

      {state.headerFilters && (
        <Button type="button" variant="outline" size="sm" onClick={() => state.setHeaderFilters("")}>
          Clear all column filters
        </Button>
      )}
      {/* Table */}
      {renderStockTransfersContent()}

      {/* Edit Notes Dialog */}
      <StockTransfersDialogSection
        editNotes={state.editNotes}
        editingTransfer={state.editingTransfer}
        formatAmount={state.formatAmount}
        formatVoucherDate={state.formatVoucherDate}
        saveNotes={state.saveNotes}
        setEditNotes={state.setEditNotes}
        setEditingTransfer={state.setEditingTransfer}
        updateNotesMutation={state.updateNotesMutation}
      />
    </div>
  );
}

function renderStockTransfersDiv() {
  return (
    <div className="space-y-2">
      {[1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}
