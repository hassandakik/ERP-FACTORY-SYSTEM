import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { X, ArrowLeftRight, DollarSign, Clock, Package } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { PLAIN_HEADER_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { StatCard } from "@/components/StatCard";
import { formatCount, formatQuantity } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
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
      <div className={PLAIN_HEADER_CLASS}>
        <PageHeader
          title={mt("sales-tools-hub.stockTransfers")}
          subtitle={mt("sales-tools-hub.allStockMovementVouchers")}
        >
          <RowsExportMenu
            title={mt("sales-tools-hub.stockTransfers")}
            rows={state.filtered}
            columns={exportColumns}
            resource="erp.stock_transfers"
            period={{ from: state.period.fromDate ?? "", to: state.period.toDate ?? "" }}
          />
        </PageHeader>
      </div>

      <TransferCards state={state} />

      <div className={SURFACE_CLASS}>
        <div className="flex flex-col gap-3 border-b p-3 sm:p-4">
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

          <ColumnFilterToolbar
            testId="stock-transfer-filters"
            label={mt("sales-tools-hub.stockTransferColumnControls")}
          >
            {stockTransferFields
              .filter((field) => !(state.hideVoucherNotes && (field === "voucher" || field === "notes")))
              .map((field) => (
                <StockTransferColumnFilter key={field} state={state} field={field} />
              ))}
          </ColumnFilterToolbar>

          {state.headerFilters && (
            <Button type="button" variant="outline" size="sm" onClick={() => state.setHeaderFilters("")}>
              {mt("sales-tools-hub.clearAllColumnFilters")}
            </Button>
          )}
        </div>
        {renderStockTransfersContent()}
      </div>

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
    <div className="space-y-2 p-3 sm:p-4">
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
    { header: text("sales-tools-hub.quantity"), value: (t) => t.quantity, type: "number" },
    { header: text("sales-tools-hub.total"), value: (t) => t.totalAmount, type: "number" },
    {
      header: text("sales-tools-hub.status"),
      value: (t) => (t.inventoryApplied ? text("sales-tools-hub.applied") : text("sales-tools-hub.pending")),
    },
    ...(hideVoucherNotes ? [] : [{ header: text("sales-tools-hub.notes"), value: (t: StockTransferRow) => t.notes }]),
  ];
}

/** The period's figures; the search and column filters do not change them. */
function TransferCards({ state }: { state: ReturnType<typeof useStockTransfersState> }) {
  const { t: mt } = useModuleTranslation(salesToolsHubCatalog);
  const { transfers, isLoading: loading } = state;
  const card = { filled: true, compact: true, loading } as const;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard
        {...card}
        title={mt("sales-tools-hub.transfers")}
        value={formatCount(transfers.length)}
        icon={ArrowLeftRight}
        tone="primary"
      />
      <StatCard
        {...card}
        title={mt("sales-tools-hub.quantityMoved")}
        value={formatQuantity(sumRows(transfers, (transfer) => transfer.quantity))}
        icon={Package}
        tone="info"
      />
      <StatCard
        {...card}
        title={mt("sales-tools-hub.totalValue")}
        value={state.formatAmount(state.totalValue)}
        icon={DollarSign}
        tone="success"
      />
      <StatCard
        {...card}
        title={mt("sales-tools-hub.pending")}
        value={formatCount(state.pendingCount)}
        icon={Clock}
        tone="warning"
      />
    </div>
  );
}
