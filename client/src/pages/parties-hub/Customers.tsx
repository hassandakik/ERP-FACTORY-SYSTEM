import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import { Plus, EyeOff, Eye } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { ErpListFilters } from "@/erp-core";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useCompanyCustomersState } from "./useCompanyCustomersState";
import { CompanyCustomersDialogSection } from "./CompanyCustomersDialogSection";
import { CustomerSummaryCards } from "./CustomerSummaryCards";
import { CompanyCustomersContent } from "./CompanyCustomersContent";
import { customerDirectoryColumns } from "./customerColumns";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { partiesHubCatalog, PartiesHubMessage } from "@/i18n/catalog/parties-hub";

// Remount the filters on company switches, so the Retail default does not
// inherit the previous company's hide-zero preference while context loads.
export default function Customers({ embedded = false }: { embedded?: boolean } = {}) {
  const { selectedCompany } = useCompany();
  return <CompanyCustomers key={selectedCompany?.id ?? "loading"} embedded={embedded} />;
}

function CompanyCustomers({ embedded }: { embedded: boolean }) {
  const { t } = useModuleTranslation(partiesHubCatalog);
  const {
    customers,
    refetchCustomers,
    customersError,
    CustomerForm,
    filteredCustomers,
    form,
    formatHistoricalBaseAmount,
    handleEditClick,
    hasActiveFilters,
    hideZero,
    isCreateOpen,
    isEditOpen,
    isLoading,
    ledgerTxns,
    recordChanges,
    resetFilters,
    retailHistory,
    retailHistoryError,
    retailHistoryLoading,
    searchQuery,
    selectedCompany,
    setEditingCustomer,
    setFilter,
    setIsCreateOpen,
    setIsEditOpen,
    setStatementCustomer,
    statementCustomer,
    totalCustomers,
    totalPayable,
    totalReceivable,
    txnsLoading,
    withBalance,
  } = useCompanyCustomersState();
  const customerRules = useToolbarColumnRules(
    filteredCustomers,
    customerDirectoryColumns,
    `customers:${selectedCompany?.id ?? "none"}`,
    "customers",
    t("parties-hub.customers")
  );

  const headerActions = buildHeaderActions(isCreateOpen, setIsCreateOpen, CustomerForm);

  return (
    <div className="flex flex-col h-full gap-5 py-3 sm:p-6">
      {/* Header */}
      {!embedded && (
        <PageHeader
          title={t("parties-hub.customers")}
          subtitle={t("parties-hub.manageCustomerAccountsAnd")}
          showBackButton={false}
        >
          {headerActions}
        </PageHeader>
      )}

      <CustomerSummaryCards
        isLoading={isLoading}
        formatAmount={formatHistoricalBaseAmount}
        {...{ totalCustomers, withBalance, totalReceivable, totalPayable }}
      />

      {/* Shared search and phone filter sheet; original persisted filters remain unchanged. */}
      <ErpListFilters
        search={searchQuery}
        onSearchChange={(value) => setFilter("searchQuery", value)}
        searchPlaceholder={t("parties-hub.searchCustomers")}
        searchTestId="input-search-customers"
        mobileFilters
        filterLabel={t("parties-hub.customerFilters")}
        activeFilterCount={hasActiveFilters ? 1 : 0}
        onResetFilters={resetFilters}
        filters={
          <Button
            variant="outline"
            type="button"
            onClick={() => setFilter("hideZero", !hideZero)}
            data-testid="button-toggle-hide-zero"
          >
            {hideZero ? <Eye className="me-2 h-4 w-4" /> : <EyeOff className="me-2 h-4 w-4" />}
            {hideZero ? t("parties-hub.showZero") : t("parties-hub.hideZero")}
          </Button>
        }
        actions={
          <>
            {hasActiveFilters && (
              <Button variant="outline" type="button" onClick={resetFilters} data-testid="button-reset-filters">
                {t("parties-hub.resetFilters")}
              </Button>
            )}
            {embedded && headerActions}
          </>
        }
      />

      {/* Table */}
      {!isLoading && customerRules.controls}
      <CompanyCustomersContent
        customers={customers}
        customersError={customersError}
        filteredCustomers={customerRules.filteredRows}
        formatHistoricalBaseAmount={formatHistoricalBaseAmount}
        handleEditClick={handleEditClick}
        isLoading={isLoading}
        recordChanges={recordChanges}
        refetchCustomers={refetchCustomers}
        searchQuery={searchQuery}
        selectedCompany={selectedCompany}
        setStatementCustomer={setStatementCustomer}
      />

      {/* Edit Dialog */}
      <Dialog
        open={isEditOpen}
        onOpenChange={(open) => {
          setIsEditOpen(open);
          if (!open) {
            setEditingCustomer(null);
            form.reset({
              companyId: selectedCompany?.id || 0,
              legalName: "",
              phone: "",
              openingBalance: "0",
              openingBalanceSide: "Dr",
            });
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("parties-hub.editCustomerLabel")}</DialogTitle>
          </DialogHeader>
          <CustomerForm isEdit={true} />
        </DialogContent>
      </Dialog>

      {/* Statement Dialog */}
      <CompanyCustomersDialogSection
        formatHistoricalBaseAmount={formatHistoricalBaseAmount}
        ledgerTxns={ledgerTxns}
        retailHistory={retailHistory}
        retailHistoryError={retailHistoryError}
        retailHistoryLoading={retailHistoryLoading}
        selectedCompany={selectedCompany}
        setStatementCustomer={setStatementCustomer}
        statementCustomer={statementCustomer}
        txnsLoading={txnsLoading}
      />
    </div>
  );
}

function buildHeaderActions(
  isCreateOpen: boolean,
  setIsCreateOpen: React.Dispatch<React.SetStateAction<boolean>>,
  CustomerForm: ReturnType<typeof useCompanyCustomersState>["CustomerForm"]
) {
  return (
    <>
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        {renderCreateCustomerButton()}
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              <PartiesHubMessage k="parties-hub.addCustomer" />
            </DialogTitle>
          </DialogHeader>
          <CustomerForm isEdit={false} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function renderCreateCustomerButton() {
  return (
    <DialogTrigger asChild>
      <Button data-testid="button-create-customer">
        <Plus className="me-2 h-4 w-4" />
        <PartiesHubMessage k="parties-hub.addCustomer" />
      </Button>
    </DialogTrigger>
  );
}
