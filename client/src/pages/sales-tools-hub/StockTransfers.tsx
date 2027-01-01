import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { X, ArrowLeftRight, DollarSign, Clock } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { ErpListFilters } from "@/erp-core";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import {
  StockTransfersDialogSection,
  useStockTransfersState,
  type StockTransferRow,
  type StockTransfersProps,
} from "./useStockTransfersState";
import { StockTransfersContent } from "./StockTransfersContent";
import { StockTransferColumnFilter } from "./StockTransferColumnFilter";
import { stockTransferFields } from "@shared/stockTransferHeaders";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesToolsHubCatalog, salesToolsHubText as text } from "@/i18n/catalog/sales-tools-hub";

export default function StockTransfers(props: StockTransfersProps) {
  const { t: mt } = useModuleTranslation(salesToolsHubCatalog);
  const state = useStockTransfersState(props);

  const exportColumns = transferExportColumns(state);

  const emptyDescription = () =>
    state.headerFilters
      ? mt("sales-tools-hub.clearOrAdjustThe")
      : state.search
        ? mt("sales-tools-hub.tryAdjustingYourSearch")
        : mt("sales-tools-hub.noStockTransfersIn");
  const renderStockTransfersContent = () =>
    state.isLoading ? (
      renderStockTransfersDiv()
    ) : state.isError && state.transfers.length === 0 ? (
      <ErrorState
        onAction={() => void state.refetch()}
        actionLabel={mt("sales-tools-hub.tryAgain")}
        className="py-16"
      />
    ) : state.filtered.length === 0 ? (
      <EmptyState
        icon={ArrowLeftRight}
        title={mt("sales-tools-hub.noTransfersFound")}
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
        title={mt("sales-tools-hub.stockTransfers")}
        subtitle={mt("sales-tools-hub.allStockMovementVouchers")}
        icon={<ArrowLeftRight className="h-5 w-5" />}
      >
        <RowsExportMenu
          title={mt("sales-tools-hub.stockTransfers")}
          rows={state.filtered}
          columns={exportColumns}
          resource="erp.stock_transfers"
          period={{ from: state.period.fromDate ?? "", to: state.period.toDate ?? "" }}
        />
      </PageHeader>

      {/* Stats pill bar */}
      <div className="flex flex-wrap gap-3">
        <TransferCount state={state} />
        <TransferValueTotal state={state} />
        <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
          <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground leading-none mb-0.5">{mt("sales-tools-hub.pending")}</p>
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
        searchPlaceholder={mt("sales-tools-hub.searchByVoucherLocation")}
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
              {mt("sales-tools-hub.resetFilters")}
            </Button>
          ) : undefined
        }
      />

      <PhoneFilterRow
        className="rounded-lg border bg-card p-2"
        role="toolbar"
        aria-label={mt("sales-tools-hub.stockTransferColumnControls")}
      >
        {stockTransferFields
          .filter((field) => !(state.hideVoucherNotes && (field === "voucher" || field === "notes")))
          .map((field) => (
            <StockTransferColumnFilter key={field} state={state} field={field} />
          ))}
      </PhoneFilterRow>

      {state.headerFilters && (
        <Button type="button" variant="outline" size="sm" onClick={() => state.setHeaderFilters("")}>
          {mt("sales-tools-hub.clearAllColumnFilters")}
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

function transferExportColumns({
  hideVoucherNotes,
  formatVoucherDate,
}: Pick<
  ReturnType<typeof useStockTransfersState>,
  "hideVoucherNotes" | "formatVoucherDate"
>): RowsExportColumn<StockTransferRow>[] {
  return [
    ...(hideVoucherNotes
      ? []
      : [{ header: text("sales-tools-hub.voucher"), value: (t: StockTransferRow) => t.voucherNumber }]),
    { header: text("sales-tools-hub.date"), value: (t) => formatVoucherDate(t.voucherDate) },
    { header: text("sales-tools-hub.from"), value: (t) => t.sourceLocationName },
    { header: text("sales-tools-hub.to"), value: (t) => t.destinationLocationName },
    { header: text("sales-tools-hub.items"), value: (t) => (t.stockItemNames ?? []).join(", ") },
    { header: text("sales-tools-hub.total"), value: (t) => t.totalAmount, type: "number" },
    {
      header: text("sales-tools-hub.status"),
      value: (t) => (t.inventoryApplied ? text("sales-tools-hub.applied") : text("sales-tools-hub.pending")),
    },
    ...(hideVoucherNotes ? [] : [{ header: text("sales-tools-hub.notes"), value: (t: StockTransferRow) => t.notes }]),
  ];
}

function TransferCount({
  state,
}: {
  state: Pick<ReturnType<typeof useStockTransfersState>, "isLoading" | "transfers">;
}) {
  const { t: mt } = useModuleTranslation(salesToolsHubCatalog);
  return (
    <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
      <ArrowLeftRight className="h-4 w-4 text-muted-foreground shrink-0" />
      <div>
        <p className="text-xs text-muted-foreground leading-none mb-0.5">{mt("sales-tools-hub.transfers")}</p>
        {state.isLoading ? (
          <Skeleton className="h-5 w-10 mt-0.5" />
        ) : (
          <p className="text-lg font-semibold leading-none">{state.transfers.length}</p>
        )}
      </div>
    </div>
  );
}

function TransferValueTotal({
  state,
}: {
  state: Pick<ReturnType<typeof useStockTransfersState>, "isLoading" | "totalValue" | "formatAmount">;
}) {
  const { t: mt } = useModuleTranslation(salesToolsHubCatalog);
  return (
    <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
      <DollarSign className="h-4 w-4 text-muted-foreground shrink-0" />
      <div>
        <p className="text-xs text-muted-foreground leading-none mb-0.5">{mt("sales-tools-hub.totalValue")}</p>
        {state.isLoading ? (
          <Skeleton className="h-5 w-20 mt-0.5" />
        ) : (
          <p className="text-lg font-semibold leading-none font-mono">{state.formatAmount(state.totalValue)}</p>
        )}
      </div>
    </div>
  );
}
