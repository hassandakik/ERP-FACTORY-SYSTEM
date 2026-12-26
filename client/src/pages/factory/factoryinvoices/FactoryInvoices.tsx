import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronDown } from "lucide-react";
import { InvoiceDashboardMetrics } from "./InvoiceDashboardMetrics";
import { InvoiceSummaryBar } from "@/components/InvoiceSummaryBar";
import { getEstimatedKg, getEstimatedPrice, getRemainingBales } from "./invoiceCalculations";
import { ShippingAvailabilityTable } from "../factoryshippingcontainers/components/ShippingAvailabilityTable";
import { ScheduledContainersTable } from "../factoryshippingcontainers/components/ScheduledContainersTable";
import { FactoryInvoicesSection, useFactoryInvoicesState } from "./FactoryInvoicesSection";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { FactoryInvoicesFilterTabs } from "./FactoryInvoicesFilterTabs";
import { FactoryInvoicesSearchToolbar } from "./FactoryInvoicesSearchToolbar";
import { useInvoiceDirectoryColumnRules } from "./useInvoiceDirectoryColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

export default function FactoryInvoices() {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const {
    allowedInvoiceColumns,
    changeCustomerMutation,
    changingCustomerOrderId,
    colCount,
    customerFilter,
    customerGroups,
    customers,
    dragIdxRef,
    dropIdx,
    expandedCustomers,
    filteredOrders,
    formatDisplayDate,
    fromDate,
    handleDragEnd,
    handleDragOver,
    handleDragStart,
    handleDrop,
    moveGroup,
    hideTotalsUsd,
    isColumnVisible,
    isError,
    isLoading,
    newCustomerId,
    orderRowContext,
    orderedCustomerGroups,
    scopedOrders,
    searchTerm,
    setChangingCustomerOrderId,
    setColumnVisible,
    setCustomerFilter,
    setFromDate,
    setNewCustomerId,
    setSearchTerm,
    setShowHidden,
    setShowMoreFilters,
    setStatusFilter,
    setTablePrefs,
    setToDate,
    showHidden,
    showMoreFilters,
    statusFilter,
    statusFilters,
    toDate,
    toggleCustomer,
    visibleOptionalColumns,
  } = useFactoryInvoicesState();
  const columnRules = useInvoiceDirectoryColumnRules(
    filteredOrders,
    isColumnVisible,
    JSON.stringify([customerFilter, statusFilter, searchTerm, fromDate, toDate, showHidden]),
    !isLoading && !isError
  );

  const resolveValue = () => ({
    fromDate,
    toDate,
    preset: fromDate || toDate ? ("custom" as const) : ("all_time" as const),
  });
  return (
    <div className="flex min-w-0 flex-col gap-3 p-3 sm:p-4" data-testid="invoicing-modern-dashboard">
      <Dialog
        open={changingCustomerOrderId !== null}
        onOpenChange={(open) => {
          if (!open) setChangingCustomerOrderId(null);
        }}
      >
        <DialogContent>
          {renderDialogHeader()}
          {renderSelectNewLoadingCustomer(newCustomerId, setNewCustomerId, customers)}
          <DialogFooter>
            <Button variant="outline" onClick={() => setChangingCustomerOrderId(null)}>
              {t("factory-sales.cancel")}
            </Button>
            <Button
              disabled={!newCustomerId || changeCustomerMutation.isPending}
              onClick={() => {
                if (changingCustomerOrderId !== null && newCustomerId) {
                  changeCustomerMutation.mutate({
                    orderId: changingCustomerOrderId,
                    customerId: Number(newCustomerId),
                  });
                }
              }}
            >
              {t("factory-sales.saveCustomer")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {isError && <FailedToLoadDataSection />}

      {!isLoading && <InvoiceDashboardMetrics orders={scopedOrders} hideTotalsUsd={hideTotalsUsd} />}
      <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm dark:bg-card">
        {/* Toolbar strip */}
        <FactoryInvoicesFilterTabs
          statusFilters={statusFilters}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          scopedOrders={scopedOrders}
          showHidden={showHidden}
          setShowHidden={setShowHidden}
          customerFilter={customerFilter}
          setCustomerFilter={setCustomerFilter}
          customers={customers}
        />
        {/* Search and column controls retain all existing invoice actions. */}
        <FactoryInvoicesSearchToolbar
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          showMoreFilters={showMoreFilters}
          fromDate={fromDate}
          toDate={toDate}
          setShowMoreFilters={setShowMoreFilters}
          visibleOptionalColumns={visibleOptionalColumns}
          allowedInvoiceColumns={allowedInvoiceColumns}
          isColumnVisible={isColumnVisible}
          setColumnVisible={setColumnVisible}
          setTablePrefs={setTablePrefs}
          orderedCustomerGroups={orderedCustomerGroups}
          formatDisplayDate={formatDisplayDate}
        />
        {showMoreFilters && (
          <div className="flex flex-wrap items-end gap-3 border-b border-border/60 bg-muted/20 px-3 py-3">
            <div className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>{t("factory-sales.period")}</span>
              <ReportPeriodFilter
                value={resolveValue()}
                onChange={(v) => {
                  setFromDate(v.fromDate);
                  setToDate(v.toDate);
                }}
                data-testid="invoice-period-filter"
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-9 rounded-lg text-xs"
              onClick={() => {
                setFromDate("");
                setToDate("");
                setSearchTerm("");
              }}
              data-testid="button-reset-invoice-filters"
            >
              {t("factory-sales.clearDatesSearch")}
            </Button>
          </div>
        )}

        {/* Summary bar */}
        {!isLoading && filteredOrders.length > 0 && (
          <details className="group border-b border-border/60 bg-muted/[0.06]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted/20">
              <span className="inline-flex items-center gap-2">
                <ChevronDown className="h-3.5 w-3.5 -rotate-90 transition-transform group-open:rotate-0" />
                {tNode("factory-sales.loadingAnalysisOrders", { count: filteredOrders.length })}
              </span>
              <span className="text-[11px] font-normal">{t("factory-sales.balesWeightAndRemaining")}</span>
            </summary>
            <div className="px-3 pt-2">
              <InvoiceSummaryBar
                orders={filteredOrders}
                hideTotalsUsd={hideTotalsUsd}
                getRemainingBales={getRemainingBales}
                getEstimatedKg={getEstimatedKg}
                getEstimatedPrice={getEstimatedPrice}
              />
            </div>
          </details>
        )}

        {!isLoading && !isError && (
          <div className="px-3 pt-2">
            {columnRules.controls}
            {columnRules.active && (
              <p className="text-xs text-muted-foreground">{t("factory-sales.showingMatchingIndividualOrder")}</p>
            )}
          </div>
        )}
        {isLoading ? (
          <div className="space-y-3 p-4">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : (
          <FactoryInvoicesSection
            colCount={colCount}
            flatOrders={columnRules.active && !isError ? columnRules.filteredRows : undefined}
            customerGroups={customerGroups}
            dragIdxRef={dragIdxRef}
            dropIdx={dropIdx}
            expandedCustomers={expandedCustomers}
            handleDragEnd={handleDragEnd}
            handleDragOver={handleDragOver}
            handleDragStart={handleDragStart}
            handleDrop={handleDrop}
            moveGroup={moveGroup}
            isColumnVisible={isColumnVisible}
            orderRowContext={orderRowContext}
            orderedCustomerGroups={orderedCustomerGroups}
            toggleCustomer={toggleCustomer}
          />
        )}

        {/* Scheduled containers above existing container availability */}
        <div className="space-y-3 border-t border-border/60 bg-muted/[0.04] px-3 py-3">
          <ScheduledContainersTable />
          <ShippingAvailabilityTable />
        </div>
      </div>
    </div>
  );
}

function renderSelectNewLoadingCustomer(
  newCustomerId: string,
  setNewCustomerId: React.Dispatch<React.SetStateAction<string>>,
  customers: ReturnType<typeof useFactoryInvoicesState>["customers"]
) {
  return (
    <Select value={newCustomerId} onValueChange={setNewCustomerId}>
      <SelectTrigger data-testid="select-new-loading-customer">
        <SelectValue placeholder={factorySalesText("factory-sales.chooseNewCustomer")} />
      </SelectTrigger>
      <SelectContent>
        {customers.map((customer) => (
          <SelectItem key={customer.id} value={String(customer.id)}>
            {customer.legalName}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function renderDialogHeader() {
  return (
    <DialogHeader>
      <DialogTitle>
        <FactorySalesMessage k="factory-sales.changeLoadingCustomer" />
      </DialogTitle>
      <DialogDescription>
        <FactorySalesMessage k="factory-sales.keepAllExistingLoaded" />
      </DialogDescription>
    </DialogHeader>
  );
}

function FailedToLoadDataSection() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div
      className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      data-testid="error-invoices-load"
    >
      {t("factory-sales.failedToLoadData")}
    </div>
  );
}
