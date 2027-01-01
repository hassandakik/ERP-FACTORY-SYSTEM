import { PageHeader } from "@/components/PageHeader";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Plus, Users, DollarSign } from "lucide-react";
import { usePOSCustomersState } from "./usePOSCustomersState";
import { POSCustomersDialogSection } from "./POSCustomersDialogSection";
import { POSCustomersSection } from "./POSCustomersSection";
import { POSCustomerCreateDialog } from "./POSCustomerCreateDialog";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { POSCustomer } from "./usePOSCustomersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";
import { posCustomerBalanceColumns } from "./posCustomerBalanceColumns";

const customerColumns = defineLoadedTableColumns(
  ["name", "phone"] as const,
  {
    get name() {
      return posText("pos.customerName");
    },
    get phone() {
      return posText("pos.phone");
    },
  },
  { name: "text", phone: "text" },
  {
    name: (row: POSCustomer) => row.legalName,
    phone: (row: POSCustomer) => row.phone || null,
  }
);

export default function POSCustomers() {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const {
    customers,
    canCreateCustomer,
    isPosCashier,
    refetch,
    isError,
    closingBalance,
    createMutation,
    filteredCustomers,
    form,
    formatAmount,
    formatCashAmount,
    handlePrint,
    hasActiveFilters,
    isCreateOpen,
    isLoading,
    onSubmit,
    openingBalance,
    printRef,
    resetFilters,
    searchQuery,
    selectedCompany,
    setFilter,
    setIsCreateOpen,
    setStatementCustomer,
    sorted,
    statementCustomer,
    totalCr,
    totalCustomers,
    totalDr,
    totalReceivables,
    txnsLoading,
  } = usePOSCustomersState();
  const customerHeaders = useLoadedTableColumnMenus(
    filteredCustomers,
    customerColumns,
    `pos-customers:${selectedCompany?.id ?? "none"}:${searchQuery}`,
    "pos-customers"
  );
  const displayedCustomers = customerHeaders.filteredRows;

  const renderCustomerBalanceRow = () =>
    isError && customers.length === 0 ? (
      <ErrorState onAction={() => void refetch()} actionLabel={t("pos.tryAgain")} className="py-12" />
    ) : filteredCustomers.length === 0 ? (
      <EmptyState
        icon={Users}
        title={searchQuery ? t("pos.noCustomersFound") : t("pos.noCustomersYet")}
        description={searchQuery ? t("pos.tryADifferentSearch") : t("pos.createYourFirstCustomer")}
        className="py-12"
      />
    ) : (
      <div className="space-y-2">
        {customerHeaders.active && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              {tNode("pos.pOSCustomers.showingOfCustomersCustomerTotalsRemain", {
                count: displayedCustomers.length,
                count2: filteredCustomers.length,
              })}
            </span>
            <button type="button" className="underline" onClick={customerHeaders.clear}>
              {t("pos.pOSCustomers.clearColumnFilters")}
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-1 sm:hidden" aria-label={t("pos.pOSCustomers.posCustomerColumnFilters")}>
          {customerColumns.fields.map((field) => customerHeaders.render(field, "mobile"))}
        </div>
        <div className="border rounded-xl overflow-hidden">
          <div className="table-responsive">
            <DataTable
              columns={posCustomerBalanceColumns(formatCashAmount, (field) => customerHeaders.render(field, "desktop"))}
              rows={displayedCustomers}
              rowKey={(customer) => customer.id}
              rowProps={(customer) => ({
                className: "hover-elevate",
                "data-testid": `row-customer-${customer.id}`,
              })}
              onRowClick={setStatementCustomer}
              emptyMessage={t("pos.pOSCustomers.noCustomersMatchTheseColumnRules")}
            />
          </div>
        </div>
      </div>
    );
  return (
    <div className="w-full min-w-0 max-w-full p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title={t("pos.pOSCustomers.customers")} subtitle={t("pos.manageCustomerAccounts")} />
        {canCreateCustomer && (
          <Button size="sm" onClick={() => setIsCreateOpen(true)} data-testid="button-create-customer">
            <Plus className="me-2 h-4 w-4" />
            {t("pos.pOSCustomers.newCustomer")}
          </Button>
        )}
        <POSCustomerCreateDialog {...{ createMutation, form, isCreateOpen, isPosCashier, onSubmit, setIsCreateOpen }} />
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
          <Users className="h-4 w-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground leading-none mb-0.5">{t("pos.pOSCustomers.totalCustomers")}</p>
            {isLoading ? (
              <Skeleton className="h-5 w-10 mt-0.5" />
            ) : (
              <p className="text-lg font-semibold leading-none" data-testid="text-total-customers">
                {totalCustomers}
              </p>
            )}
          </div>
        </div>
        <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
          <DollarSign className="h-4 w-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground leading-none mb-0.5">
              {t("pos.pOSCustomers.totalReceivables")}
            </p>
            {isLoading ? (
              <Skeleton className="h-5 w-20 mt-0.5" />
            ) : (
              <p className="text-lg font-semibold leading-none font-mono" data-testid="text-total-receivables">
                {formatCashAmount(totalReceivables)}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <DataTableToolbar
          search={searchQuery}
          onSearchChange={(value) => setFilter("searchQuery", value)}
          searchPlaceholder={t("pos.searchCustomers")}
          searchTestId="input-search-customers"
          actions={
            hasActiveFilters ? (
              <Button variant="outline" type="button" onClick={resetFilters} data-testid="button-reset-filters">
                {t("pos.pOSCustomers.resetFilters")}
              </Button>
            ) : undefined
          }
        />
        {isLoading ? (
          <div className="space-y-2">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          renderCustomerBalanceRow()
        )}
      </div>

      {/* Customer Statement Dialog */}
      <POSCustomersDialogSection
        closingBalance={closingBalance}
        formatAmount={formatAmount}
        formatCashAmount={formatCashAmount}
        handlePrint={handlePrint}
        openingBalance={openingBalance}
        setStatementCustomer={setStatementCustomer}
        sorted={sorted}
        statementCustomer={statementCustomer}
        totalCr={totalCr}
        totalDr={totalDr}
        txnsLoading={txnsLoading}
      />

      {/* Hidden print template */}
      <POSCustomersSection
        closingBalance={closingBalance}
        formatAmount={formatAmount}
        formatCashAmount={formatCashAmount}
        openingBalance={openingBalance}
        printRef={printRef}
        selectedCompany={selectedCompany}
        sorted={sorted}
        statementCustomer={statementCustomer}
        totalCr={totalCr}
        totalDr={totalDr}
      />
    </div>
  );
}
