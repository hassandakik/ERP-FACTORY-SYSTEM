import { Button } from "@/components/ui/button";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { DocumentsModal } from "../factoryshippingcontainers/components/DocumentsModal";
import { WhatsAppModal } from "../factoryshippingcontainers/components/WhatsAppModal";
import { ShippingAvailabilityTable } from "../factoryshippingcontainers/components/ShippingAvailabilityTable";
import { ScheduledContainersTable } from "../factoryshippingcontainers/components/ScheduledContainersTable";
import { FilterPanel } from "../factoryshippingcontainers/components/FilterPanel";
import { ShippingToolbar } from "../factoryshippingcontainers/components/ShippingToolbar";
import { ShippingListExport } from "../factoryshippingcontainers/components/ShippingListExport";
import { DoneContainersSection } from "../factoryshippingcontainers/components/DoneContainersSection";
import { ShippingConfirmDialogs } from "../factoryshippingcontainers/components/ShippingConfirmDialogs";
import { ShippingDashboardOverview } from "../factoryshippingcontainers/components/ShippingDashboardOverview";
import { ShippingStatusChips } from "../factoryshippingcontainers/components/ShippingStatusChips";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { useFactoryShippingContainersModel } from "./FactoryShippingContainersModel";
import { FactoryShippingContainersTable } from "./FactoryShippingContainersTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

const INVOICE_FILE_INPUT = {
  get "aria-label"() {
    return factoryProductionText("factory-production.upload");
  },
  "data-testid": "input-shipping-invoice-file",
} as const;

export default function FactoryShippingContainers() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const m = useFactoryShippingContainersModel();

  return (
    <>
      <div className="space-y-3" data-testid="shipping-compact-dashboard">
        <ShippingDashboardOverview
          rows={m.scopedRows}
          today={m.today}
          dateFrom={m.dateFrom}
          dateTo={m.dateTo}
          onDateFrom={m.setDateFrom}
          onDateTo={m.setDateTo}
          onOpenInvoicing={() => m.navigate("/factory/sales/new")}
          allowNewOrder={Boolean(m.me?.role && !isExistingRecordReadOnlyRole(m.me.role))}
          showOrderValue={m.colVis.containerCost}
        />
        {renderShippingToolbar(m)}

        {m.showFilters && (
          <FilterPanel
            filterDocs={m.filterDocs}
            setFilterDocs={(value) => {
              m.setFilterDocs(value);
              m.setQuickMode("all");
            }}
            filterStatus={m.filterStatus}
            setFilterStatus={(value) => {
              m.setFilterStatus(value);
              m.setQuickMode("all");
            }}
          />
        )}

        <ShippingStatusChips
          rows={m.scopedRows}
          today={m.today}
          filterStatus={m.filterStatus}
          filterDocs={m.filterDocs}
          quickMode={m.quickMode}
          onSelect={m.applyQuickSelection}
        />
        <p className="px-1 text-[11px] text-muted-foreground">
          {t("factory-production.selectContainerDestinationEta")}
        </p>

        {!m.isLoading && !m.activeComplete && <TheFullActiveShippingSection m={m} />}
        {m.activeComplete && m.columnRules.controls}
        {/* ── Main Table ── */}
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm dark:bg-card">
          <FactoryShippingContainersTable m={m} />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-2 text-xs text-muted-foreground">
            <span>
              {tNode("factory-production.showingOfOrders", {
                value: m.tableRowCount === 0 ? 0 : (m.currentPage - 1) * m.pageSize + 1,
                min: Math.min(m.currentPage * m.pageSize, m.tableRowCount),
                tableRowCount: m.tableRowCount,
              })}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="icon"
                variant="outline"
                className="h-8 w-8 rounded-lg"
                disabled={m.currentPage <= 1}
                onClick={() => m.setPage((value) => Math.max(1, value - 1))}
                aria-label={t("factory-production.previousShippingPage")}
                data-testid="shipping-prev-page"
              >
                <ArrowLeft className="h-3.5 w-3.5 rtl:-scale-x-100" />
              </Button>
              <span className="min-w-14 text-center tabular-nums">
                {m.currentPage} / {m.pageCount}
              </span>
              <Button
                size="icon"
                variant="outline"
                className="h-8 w-8 rounded-lg"
                disabled={m.currentPage >= m.pageCount}
                onClick={() => m.setPage((value) => Math.min(m.pageCount, value + 1))}
                aria-label={t("factory-production.nextShippingPage")}
                data-testid="shipping-next-page"
              >
                <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
              </Button>
              <Select value={String(m.pageSize)} onValueChange={(value) => m.setPageSize(Number(value))}>
                {renderShippingPageSize()}
                <SelectContent>
                  <SelectItem value="10">{t("factory-production.t10Page")}</SelectItem>
                  <SelectItem value="20">{t("factory-production.t20Page")}</SelectItem>
                  <SelectItem value="50">{t("factory-production.t50Page")}</SelectItem>
                  <SelectItem value="100">{t("factory-production.t100Page")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* ── Scheduled Containers and Container Availability ── */}
        <ScheduledContainersTable />
        <ShippingAvailabilityTable />

        {/* ── Done / Hidden Containers ── */}
        <DoneContainersSection
          expanded={m.doneExpanded}
          onToggleExpanded={() => m.setDoneExpanded((v) => !v)}
          done={m.done}
          completeRows={m.completeDoneRows}
          loading={m.doneLoading}
          loadError={m.doneError}
          doneTotal={m.doneTotal}
          doneTotalPages={m.doneTotalPages}
          donePage={m.donePage}
          onDonePage={m.setDonePage}
          restorePending={m.restoreMutation.isPending}
          onView={m.setDocsRowId}
          onRestore={(id) => m.restoreMutation.mutate(id)}
          onDelete={m.setPendingDeleteId}
        />
      </div>

      {/* Hidden file input for shipping invoice upload */}
      <input
        ref={m.shippingInvoiceInputRef}
        type="file"
        accept="application/pdf,image/*"
        className="hidden"
        onChange={m.handleShippingInvoiceFileChange}
        {...INVOICE_FILE_INPUT}
      />

      {/* ── Dialogs ── */}
      <DocumentsModal
        open={!!m.docsRowId}
        rowId={m.docsRowId}
        invoiceNumber={m.docsRow?.invoiceNumber || ""}
        onClose={() => m.setDocsRowId(null)}
      />

      <WhatsAppModal
        open={!!m.waRowId}
        rowId={m.waRowId}
        onClose={() => m.setWaRowId(null)}
        onMarkDone={(id, markWaSent) => m.doneMutation.mutate({ id, markWaSent })}
      />

      <ShippingConfirmDialogs
        pendingDeleteId={m.pendingDeleteId}
        onCancelDelete={() => m.setPendingDeleteId(null)}
        onConfirmDelete={(id) => {
          m.deleteRowMutation.mutate(id);
          m.setPendingDeleteId(null);
        }}
        pendingDoneId={m.pendingDoneId}
        onCancelDone={() => m.setPendingDoneId(null)}
        onConfirmDone={(id) => {
          m.doneMutation.mutate({ id });
          m.setPendingDoneId(null);
        }}
      />
    </>
  );
}

function TheFullActiveShippingSection({ m }: { m: ReturnType<typeof useFactoryShippingContainersModel> }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div role="status" className="flex items-center gap-2 text-sm text-warning-soft-foreground">
      {t("factory-production.theFullActiveShipping")}
      <Button size="sm" variant="outline" onClick={() => void m.refetchActive()}>
        {t("factory-production.retry")}
      </Button>
    </div>
  );
}

function renderShippingPageSize() {
  return (
    <SelectTrigger
      className="h-8 w-[98px] rounded-lg text-xs"
      aria-label={factoryProductionText("factory-production.shippingRowsPerPage")}
      data-testid="shipping-page-size"
    >
      <SelectValue />
    </SelectTrigger>
  );
}

function renderShippingToolbar(m: ReturnType<typeof useFactoryShippingContainersModel>) {
  return (
    <ShippingToolbar
      search={m.search}
      onSearch={m.setSearch}
      filterStatus={m.filterStatus}
      onFilterStatus={(value) => {
        m.setFilterStatus(value);
        m.setQuickMode("all");
      }}
      destinationFilter={m.destinationFilter}
      onDestinationFilter={m.setDestinationFilter}
      destinations={m.destinations}
      shippingCompanyFilter={m.shippingCompanyFilter}
      onShippingCompanyFilter={m.setShippingCompanyFilter}
      shippingCompanies={m.shippingCompanies}
      showFilters={m.showFilters}
      onToggleFilters={() => m.setShowFilters((v) => !v)}
      hasActiveFilters={m.hasActiveFilters}
      colVis={m.colVis}
      toggleCol={m.toggleCol}
      showAllCols={m.showAllCols}
      hiddenCount={m.hiddenCount}
      exportMenu={
        m.activeComplete ? (
          <ShippingListExport rows={m.filtered} colVis={m.colVis} period={{ from: m.dateFrom, to: m.dateTo }} />
        ) : undefined
      }
    />
  );
}
