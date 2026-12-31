import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { ErpListFilters, erpCanDenialMessage as canDenialMessage } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Eye, EyeOff, Search, Truck } from "lucide-react";
import { type SupplierDateFilter } from "./ledgerSummaries";
import { SupplierDetailDialog } from "./SupplierDetailDialog";
import { SuppliersSection, useSuppliersState } from "./useSuppliersState";
import { SuppliersContent } from "./SuppliersContent";
import { supplierDirectoryColumns } from "./supplierColumns";
import { AddSupplierButton } from "./AddSupplierButton";
import { ZeroBalanceNotice } from "./ZeroBalanceNotice";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

export default function Suppliers({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useModuleTranslation(suppliersCatalog);
  const state = useSuppliersState();
  const {
    refetch,
    isError,
    companies,
    companyFilter,
    dateFilter,
    destinationFilter,
    dialogTab,
    formatAmount,
    handleCloseDialog,
    handleContainerClick,
    handleExportToExcel,
    handlePOClick,
    handleSupplierClick,
    handleTransactionClick,
    hasActiveFilters,
    hiddenZeroCount,
    hidePayments,
    hideZeroBalance,
    isLoading,
    isProperties,
    ledgerLoading,
    mayExportSupplier,
    navigate,
    posLoading,
    purchaseOrders,
    recordChanges,
    resetFilters,
    searchTerm,
    selectedCompany,
    selectedSupplier,
    setCompanyFilter,
    setDateFilter,
    setDestinationFilter,
    setDialogTab,
    setFilter,
    setHidePayments,
    sortedSuppliers,
    suppliers,
    tradingCopy,
    unifiedLedger,
  } = state;
  const supplierRules = useToolbarColumnRules(
    sortedSuppliers,
    supplierDirectoryColumns,
    `suppliers:${selectedCompany?.id ?? "none"}`,
    "suppliers",
    t("suppliers.suppliers")
  );
  const shownSuppliers = supplierRules.filteredRows;

  const headerActions = (
    <>
      <AddSupplierButton
        label={tradingCopy.addSupplier}
        propertiesRole={isProperties ? (selectedCompany?.role ?? "") : null}
        navigate={navigate}
        onCreated={() => void refetch()}
      />
      <RowsExportMenu
        title={t("suppliers.suppliers")}
        rows={shownSuppliers}
        columns={[
          { header: t("suppliers.supplier"), value: (supplier) => supplier.legalName },
          {
            header: t("suppliers.status"),
            value: (supplier) => (supplier.active ? t("suppliers.active") : t("suppliers.inactive")),
          },
          { header: t("suppliers.containers2"), value: (supplier) => supplier.containerCount, type: "number" },
          {
            header: t("suppliers.balance"),
            value: (supplier) => (supplier.balance === 0 ? null : Math.abs(supplier.balance)),
            type: "number",
          },
          {
            header: "Dr/Cr",
            value: (supplier) => (supplier.balance === 0 ? "" : supplier.balance > 0 ? "Cr" : "Dr"),
          },
        ]}
        resource="erp.suppliers"
        size="default"
      />
    </>
  );

  const renderSuppliersContent = () =>
    isError && suppliers.length === 0 ? (
      <ErrorState onAction={() => void refetch()} actionLabel={t("suppliers.tryAgain")} className="py-16" />
    ) : suppliers.length === 0 ? (
      <EmptyState
        icon={Truck}
        title={t("suppliers.noSuppliersFound")}
        description={t("suppliers.useAddSupplierAbove")}
        className="py-16"
      />
    ) : hiddenZeroCount === suppliers.length ? (
      <EmptyState icon={Truck} title={t("suppliers.allZeroBalance")} className="py-16" />
    ) : sortedSuppliers.length === 0 || supplierRules.noMatches ? (
      <NoMatchingSuppliers />
    ) : (
      <SuppliersContent
        formatAmount={formatAmount}
        handleSupplierClick={handleSupplierClick}
        isProperties={isProperties}
        navigate={navigate}
        recordChanges={recordChanges}
        totalWeOwe={state.summary.balanceSides.weOwe}
        sortedSuppliers={shownSuppliers}
      />
    );
  return (
    <div className="space-y-5 py-3 sm:p-6">
      {!embedded && (
        <PageHeader title={t("suppliers.suppliers")} subtitle={t("suppliers.subtitle")} showBackButton={false}>
          {headerActions}
        </PageHeader>
      )}

      {/* Stat cards */}
      <SuppliersSection state={state} />

      <ErpListFilters
        search={searchTerm}
        onSearchChange={(value) => setFilter("searchTerm", value)}
        searchPlaceholder={t("suppliers.searchSuppliers")}
        searchTestId="input-supplier-search"
        mobileFilters
        filterLabel={t("suppliers.supplierFilters")}
        activeFilterCount={hasActiveFilters ? 1 : 0}
        onResetFilters={resetFilters}
        filters={
          <Button
            variant="outline"
            type="button"
            onClick={() => setFilter("hideZeroBalance", !hideZeroBalance)}
            data-testid="button-toggle-zero-balance"
          >
            {hideZeroBalance ? <Eye className="h-4 w-4 me-2" /> : <EyeOff className="h-4 w-4 me-2" />}
            {hideZeroBalance ? t("suppliers.showZero") : t("suppliers.hideZero")}
          </Button>
        }
        actions={
          <SupplierListActions showReset={hasActiveFilters} onReset={resetFilters} embedded={embedded}>
            {headerActions}
          </SupplierListActions>
        }
      />
      {/* Supplier list */}
      {!isLoading && supplierRules.controls}
      <ZeroBalanceNotice count={hiddenZeroCount} onToggle={() => setFilter("hideZeroBalance", false)} />
      {isLoading ? renderSuppliersDiv() : renderSuppliersContent()}

      {/* Supplier Details Dialog */}
      <SupplierDetailDialog
        supplier={selectedSupplier}
        companies={companies}
        formatAmount={formatAmount}
        companyFilter={companyFilter}
        onCompanyFilterChange={setCompanyFilter}
        destinationFilter={destinationFilter}
        onDestinationFilterChange={setDestinationFilter}
        dateFilter={dateFilter}
        onDateFilterChange={(v: SupplierDateFilter) => setDateFilter(v)}
        hidePayments={hidePayments}
        onToggleHidePayments={() => setHidePayments((v) => !v)}
        unifiedLedger={unifiedLedger}
        ledgerLoading={ledgerLoading}
        purchaseOrders={purchaseOrders}
        posLoading={posLoading}
        dialogTab={dialogTab}
        onDialogTabChange={setDialogTab}
        onClose={handleCloseDialog}
        onExport={voidAsync(handleExportToExcel)}
        canExport={mayExportSupplier.allowed}
        exportUnavailableReason={canDenialMessage(mayExportSupplier.reason)}
        onTransactionClick={voidAsync(handleTransactionClick)}
        onPOClick={voidAsync(handlePOClick)}
        onContainerClick={voidAsync(handleContainerClick)}
      />
    </div>
  );
}

function renderSuppliersDiv() {
  return (
    <div className="space-y-2">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="rounded-xl border bg-card p-4 flex items-center gap-4">
          <Skeleton className="w-10 h-10 rounded-lg shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-40 rounded-sm" />
            <Skeleton className="h-3 w-24 rounded-sm" />
          </div>
          <Skeleton className="h-6 w-28 rounded-md" />
        </div>
      ))}
    </div>
  );
}

function NoMatchingSuppliers() {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <div className="border rounded-xl bg-muted/20 flex flex-col items-center justify-center py-12 gap-3 text-center">
      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
        <Search className="w-5 h-5 text-muted-foreground" />
      </div>
      <div>
        <p className="text-sm font-medium">{t("suppliers.noResults")}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{t("suppliers.tryAdjustingYourSearch")}</p>
      </div>
    </div>
  );
}

/** Reset while a filter is on, then the page's own actions when the hub shows the heading. */
function SupplierListActions({
  showReset,
  onReset,
  embedded,
  children,
}: {
  showReset: boolean;
  onReset: () => void;
  embedded?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <>
      {showReset && (
        <Button variant="outline" type="button" onClick={onReset} data-testid="button-reset-filters">
          {t("suppliers.resetFilters")}
        </Button>
      )}
      {embedded && children}
    </>
  );
}
