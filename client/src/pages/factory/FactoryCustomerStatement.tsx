import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft } from "lucide-react";
import { CustomerStatementExports } from "./factorycustomerstatement/CustomerStatementExports";
import { PageHeader } from "@/components/PageHeader";
import { fmtMoney } from "./factorycustomerstatement/statementHelpers";
import { useFactoryCustomerStatementState } from "./useFactoryCustomerStatementState";
import { FactoryCustomerStatementSection, FactoryCustomerPriceListTab } from "./FactoryCustomerStatementSection";
import { FactoryCustomerStatementFilters, FactoryCustomerStatementTab } from "./FactoryCustomerStatementTab";

export default function FactoryCustomerStatement() {
  const {
    activeCustomerTab,
    addPriceDestination,
    customerId,
    deletePriceMutation,
    draftNote,
    fileInputRef,
    filterDateFrom,
    filterDateTo,
    filterDestination,
    filteredHistory,
    formatDisplayDate,
    handleExcelUpload,
    handlePriceListTemplateDownload,
    handleSavePrices,
    hasFilters,
    hasPriceEdits,
    accessQuery,
    statementQuery,
    navigate,
    newCode,
    newDestination,
    newPrice,
    priceDestination,
    priceDestinationsQuery,
    priceEdits,
    priceListQuery,
    recordChanges,
    rowNotes,
    saveNoteMutation,
    savePricesMutation,
    saveRowNote,
    savingRowNote,
    selectPriceDestination,
    setDraftNote,
    setFilterDateFrom,
    setFilterDateTo,
    setFilterDestination,
    setNewCode,
    setNewDestination,
    setNewPrice,
    setPriceEdits,
    setRequestedCustomerTab,
    setRowNotes,
    showPriceListTab,
    showStatementTab,
    statement,
    totals,
  } = useFactoryCustomerStatementState();

  const statementError = statementQuery.isError && (
    <ErrorState
      title="Could not load the customer statement"
      description={statement ? "Showing the last loaded statement." : statementQuery.error?.message}
      actionLabel="Retry"
      onAction={() => void statementQuery.refetch()}
      actionPending={statementQuery.isFetching}
    />
  );

  if (!statement) {
    return (
      <div className="space-y-4 sm:p-6">
        <PageHeader
          title="Customer Statement"
          onBack={() => navigate("/factory/customers")}
          backButtonTestId="button-back"
        />
        {showStatementTab && hasFilters && (
          <FactoryCustomerStatementFilters
            filterDestination={filterDestination}
            setFilterDestination={setFilterDestination}
            filterDateFrom={filterDateFrom}
            filterDateTo={filterDateTo}
            setFilterDateFrom={setFilterDateFrom}
            setFilterDateTo={setFilterDateTo}
            hasFilters={hasFilters}
          />
        )}
        {statementQuery.isLoading && <LoadingState title="Loading customer statement…" />}
        {statementError}
        {statementQuery.isSuccess && statementQuery.data === null && (
          <EmptyState title="Customer not found" data-testid="text-not-found" />
        )}
      </div>
    );
  }

  const { customer, currentBalance, currentBalanceSide, openingBalance, openingBalanceSide } = statement;
  const hasOpeningBalance = Number(openingBalance || 0) !== 0;

  return (
    <div className="flex h-full flex-col overflow-y-auto sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <Button variant="ghost" size="icon" onClick={() => navigate("/factory/customers")} data-testid="button-back">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <PageHeader title={customer.legalName} />
            <Badge variant={customer.active ? "default" : "secondary"} data-testid="badge-customer-status">
              {customer.active ? "Active" : "Inactive"}
            </Badge>
          </div>
          {customer.phone && (
            <p className="text-muted-foreground text-sm mt-1" data-testid="text-customer-phone">
              {customer.phone}
            </p>
          )}
        </div>
        {showStatementTab && (
          <CustomerStatementExports
            customerId={customerId}
            filterDateFrom={filterDateFrom}
            filterDateTo={filterDateTo}
            filterDestination={filterDestination}
          />
        )}
      </div>

      {statementError}

      {/* Balance cards */}
      {showStatementTab && (
        <div className={`grid grid-cols-1 gap-4 mb-6 ${hasOpeningBalance ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          <div className="rounded-xl border p-4">
            <p className="text-xs text-muted-foreground mb-1">Current Balance</p>
            <p className="text-2xl font-bold font-mono" data-testid="text-current-balance">
              {fmtMoney(currentBalance)}
            </p>
            <Badge variant="outline" className="mt-1 text-xs" data-testid="badge-balance-side">
              {currentBalanceSide}
            </Badge>
          </div>
          {hasOpeningBalance && (
            <div className="rounded-xl border p-4">
              <p className="text-xs text-muted-foreground mb-1">Opening Balance</p>
              <p className="text-xl font-semibold font-mono" data-testid="text-opening-balance">
                {fmtMoney(Number(openingBalance || 0))}
              </p>
              <Badge variant="outline" className="mt-1 text-xs">
                {openingBalanceSide}
              </Badge>
            </div>
          )}
          <div className="rounded-xl border p-4">
            <p className="text-xs text-muted-foreground mb-1">Total Invoices</p>
            <p className="text-2xl font-bold" data-testid="text-total-invoices">
              {statement.invoices.length}
            </p>
          </div>
        </div>
      )}

      {accessQuery.isLoading && <LoadingState title="Loading customer profile access…" />}
      {accessQuery.isError && (
        <ErrorState
          title="Could not load customer profile access"
          actionLabel="Retry"
          onAction={() => void accessQuery.refetch()}
          actionPending={accessQuery.isFetching}
        />
      )}
      {/* Tabs */}
      {activeCustomerTab ? (
        <Tabs
          value={activeCustomerTab}
          onValueChange={(value) => setRequestedCustomerTab(value as "statement" | "pricelist")}
          className="flex-1"
        >
          <div className="erp-mobile-scroll-tabs mb-4 pb-1">
            <TabsList className="w-max min-w-full sm:min-w-0 sm:w-fit" aria-label="Customer statement sections">
              {showStatementTab && (
                <TabsTrigger value="statement" data-testid="tab-statement">
                  Statement
                </TabsTrigger>
              )}
              {showPriceListTab && (
                <TabsTrigger value="pricelist" data-testid="tab-pricelist">
                  Price List
                  {(priceListQuery.data?.length ?? 0) > 0 && (
                    <Badge
                      variant="secondary"
                      className="ml-2 text-[11px] no-default-hover-elevate no-default-active-elevate"
                    >
                      {priceListQuery.data!.length}
                    </Badge>
                  )}
                </TabsTrigger>
              )}
            </TabsList>
          </div>

          {/* ─── Statement Tab ─── */}
          {showStatementTab && (
            <FactoryCustomerStatementTab
              filterDestination={filterDestination}
              setFilterDestination={setFilterDestination}
              filterDateFrom={filterDateFrom}
              filterDateTo={filterDateTo}
              setFilterDateFrom={setFilterDateFrom}
              setFilterDateTo={setFilterDateTo}
              hasFilters={hasFilters}
              filteredHistory={filteredHistory}
              statement={statement}
              totals={totals}
              formatDisplayDate={formatDisplayDate}
              navigate={navigate}
              recordChanges={recordChanges}
              rowNotes={rowNotes}
              saveRowNote={saveRowNote}
              savingRowNote={savingRowNote}
              setRowNotes={setRowNotes}
              draftNote={draftNote}
              setDraftNote={setDraftNote}
              saveNoteMutation={saveNoteMutation}
            />
          )}

          {/* ─── Price List Tab ─── */}
          {showPriceListTab && (
            <TabsContent value="pricelist">
              <FactoryCustomerPriceListTab
                addPriceDestination={addPriceDestination}
                deletePriceMutation={deletePriceMutation}
                fileInputRef={fileInputRef}
                handleExcelUpload={handleExcelUpload}
                handlePriceListTemplateDownload={handlePriceListTemplateDownload}
                handleSavePrices={handleSavePrices}
                hasPriceEdits={hasPriceEdits}
                newDestination={newDestination}
                priceDestination={priceDestination}
                priceDestinationsQuery={priceDestinationsQuery}
                recordChanges={recordChanges}
                savePricesMutation={savePricesMutation}
                selectPriceDestination={selectPriceDestination}
                setNewDestination={setNewDestination}
              />

              <FactoryCustomerStatementSection
                deletePriceMutation={deletePriceMutation}
                handleSavePrices={handleSavePrices}
                newCode={newCode}
                newPrice={newPrice}
                priceDestination={priceDestination}
                priceDestinationsQuery={priceDestinationsQuery}
                priceEdits={priceEdits}
                priceListQuery={priceListQuery}
                recordChanges={recordChanges}
                savePricesMutation={savePricesMutation}
                setNewCode={setNewCode}
                setNewPrice={setNewPrice}
                setPriceEdits={setPriceEdits}
              />

              <p className="text-xs text-muted-foreground mt-3">
                Excel format: columns named <span className="font-mono">article_code</span> and{" "}
                <span className="font-mono">price</span> (or <span className="font-mono">price_per_bale</span>). Prices
                are saved only to the selected destination. Use "Save as Agreed Prices" on a proforma to store its
                prices here.
              </p>
            </TabsContent>
          )}
        </Tabs>
      ) : (
        accessQuery.isSuccess && <RestrictedTabsState />
      )}
    </div>
  );
}
