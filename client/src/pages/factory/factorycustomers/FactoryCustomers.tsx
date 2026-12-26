import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Customer } from "@/pages/factory/factorycustomers/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

import { Plus, RotateCcw, History, Eye, EyeOff } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { PaginationBar } from "@/components/PaginationBar";
import { FactoryCustomerFormDialogs } from "./FactoryCustomerFormDialogs";
import { useFactoryCustomersState } from "./useFactoryCustomersState";
import { FactoryCustomersSection, FactoryCustomersSection2 } from "./FactoryCustomersSection";
import { FactoryCustomersContent } from "./FactoryCustomersContent";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

const NAME_COLUMN: DataTableColumn<Customer> = {
  id: "name",
  header: <FactorySalesMessage k="factory-sales.name" />,
  className: "font-medium text-muted-foreground",
  cell: (customer) => customer.legalName,
};

function customersColumns({
  restoreMutation,
  recordChanges,
}: {
  restoreMutation: UseMutationResult<Response, ClientErrorLike, number, unknown>;
  recordChanges: ExistingRecordChangeAccess;
}): DataTableColumn<Customer>[] {
  return [
    NAME_COLUMN,
    {
      id: "actions",
      header: "",
      label: factorySalesText("factory-sales.actions"),
      headerClassName: "w-[80px]",
      phone: "actions",
      cell: (customer) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => restoreMutation.mutate(customer.id)}
          disabled={restoreMutation.isPending || !recordChanges.allowed}
          title={recordChanges.reason ?? undefined}
          data-testid={`button-restore-customer-${customer.id}`}
        >
          <RotateCcw className="h-3 w-3 me-1" />
          <FactorySalesMessage k="factory-sales.restore" />
        </Button>
      ),
    },
  ];
}

export default function FactoryCustomers() {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const {
    balanceFilter,
    createMutation,
    customers,
    deleteMutation,
    deletedCustomers,
    deletingCustomer,
    editingCustomer,
    error,
    exportVisibleCustomers,
    formData,
    formatCashAmount,
    handleCreate,
    handleUpdate,
    isCreateOpen,
    isError,
    isLoading,
    navigate,
    netBalance,
    openCreate,
    openEdit,
    pageSize,
    pagedCustomers,
    prefs,
    recordChanges,
    refetchCustomers,
    resetForm,
    restoreMutation,
    safePage,
    saving,
    search,
    setBalanceFilter,
    setColumnVisible,
    setDeletingCustomer,
    setEditingCustomer,
    setFormData,
    setIsCreateOpen,
    setPage,
    setPrefs,
    setSearch,
    setShowZeroBalance,
    showActionsColumn,
    showBalanceColumn,
    showDeleted,
    showZeroBalance,
    totalCredit,
    totalDebit,
    totalPages,
    updateMutation,
    shownCustomers,
    columnRules,
    zeroBalanceCount,
  } = useFactoryCustomersState();

  if (isLoading) {
    return (
      <div className="flex flex-col h-full p-6 gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col h-full p-6 gap-4">
        <ErrorState
          title={t("factory-sales.customersCouldNotBe")}
          description={error?.message || t("factory-sales.pleaseTryAgain")}
          actionLabel={t("factory-sales.retry")}
          onAction={() => {
            void refetchCustomers();
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6" data-testid="factory-customers-directory">
      <FactoryCustomersContent
        customers={customers}
        formatCashAmount={formatCashAmount}
        netBalance={netBalance}
        totalCredit={totalCredit}
        totalDebit={totalDebit}
      />

      {/* Parties hub "Customers" tab: the hub PageHeader titles the page, so no second page title here. */}
      <div className="flex flex-col gap-3 border-b border-border/60 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {tNode("factory-sales.totalCustomers", { count: customers.length })}
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          {zeroBalanceCount > 0 && (
            <Button
              variant="outline"
              onClick={() => {
                setShowZeroBalance((visible) => !visible);
                setPage(1);
              }}
              aria-pressed={showZeroBalance}
              data-testid="button-toggle-zero-balance"
              size="sm"
              className="h-9 gap-2 rounded-lg px-4"
            >
              {showZeroBalance ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {showZeroBalance
                ? t("factory-sales.hide0Balance")
                : t("factory-sales.show0Balance", { zeroBalanceCount: String(zeroBalanceCount) })}
            </Button>
          )}
          {recordChanges.canCreate("POST", API.factory.customers.path) && (
            <Button onClick={openCreate} data-testid="button-add-customer" size="sm" className="gap-2">
              <Plus className="h-4 w-4" />
              {t("factory-sales.addCustomer")}
            </Button>
          )}
        </div>
      </div>

      <DataTableToolbar
        search={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder={t("factory-sales.searchByNameCode")}
        searchTestId="input-search-customers"
        className="mb-0"
        actions={
          <FactoryCustomersSection2
            balanceFilter={balanceFilter}
            exportVisibleCustomers={exportVisibleCustomers}
            refetchCustomers={refetchCustomers}
            setBalanceFilter={setBalanceFilter}
            setColumnVisible={setColumnVisible}
            setPage={setPage}
            showActionsColumn={showActionsColumn}
            showBalanceColumn={showBalanceColumn}
          />
        }
      />

      {columnRules.controls}
      <FactoryCustomersSection
        formatCashAmount={formatCashAmount}
        navigate={navigate}
        openEdit={openEdit}
        pagedCustomers={pagedCustomers}
        prefs={prefs}
        recordChanges={recordChanges}
        search={search}
        setDeletingCustomer={setDeletingCustomer}
        showActionsColumn={showActionsColumn}
        showBalanceColumn={showBalanceColumn}
        noRuleMatches={columnRules.noMatches}
        zeroBalanceCount={zeroBalanceCount}
      />
      <PaginationBar
        page={safePage}
        totalPages={totalPages}
        total={shownCustomers.length}
        pageSize={pageSize}
        onPageChange={setPage}
        noun={t("factory-sales.customers")}
        onPageSizeChange={(size) => {
          setPrefs({ pageSize: size });
          setPage(1);
        }}
      />

      {showDeleted && (
        <div className="rounded-xl border overflow-hidden mt-6">
          <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
            <History className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-semibold">{t("factory-sales.deletedCustomers")}</span>
            {deletedCustomers.length > 0 && (
              <Badge variant="secondary" className="no-default-hover-elevate no-default-active-elevate text-xs">
                {deletedCustomers.length}
              </Badge>
            )}
          </div>
          {deletedCustomers.length === 0 ? (
            <EmptyState title={t("factory-sales.noDeletedCustomersFound")} className="m-4" />
          ) : (
            <div className="table-responsive">
              <DataTable
                columns={customersColumns({ restoreMutation, recordChanges })}
                rows={deletedCustomers}
                rowKey={(customer) => customer.id}
                rowProps={(customer) => ({ "data-testid": `row-deleted-customer-${customer.id}` })}
              />
            </div>
          )}
        </div>
      )}

      <FactoryCustomerFormDialogs
        isCreateOpen={isCreateOpen}
        editingCustomer={editingCustomer}
        formData={formData}
        setFormData={setFormData}
        saving={saving}
        createPending={createMutation.isPending}
        updatePending={updateMutation.isPending}
        onCloseCreate={() => {
          setIsCreateOpen(false);
          resetForm();
        }}
        onCloseEdit={() => {
          setEditingCustomer(null);
          resetForm();
        }}
        onCreate={handleCreate}
        onUpdate={handleUpdate}
      />

      <ConfirmDialog
        open={!!deletingCustomer}
        onOpenChange={(open) => {
          if (!open) setDeletingCustomer(null);
        }}
        title={t("factory-sales.deleteCustomer")}
        tone="destructive"
        confirmText={deleteMutation.isPending ? t("factory-sales.deleting") : t("factory-sales.delete")}
        loading={deleteMutation.isPending}
        onConfirm={async () => {
          if (deletingCustomer) await deleteMutation.mutateAsync(deletingCustomer.id);
        }}
        description={
          <span>
            {tNode("factory-sales.areYouSureYou2", { legalName: <strong>{deletingCustomer?.legalName}</strong> })}
          </span>
        }
      />
    </div>
  );
}
