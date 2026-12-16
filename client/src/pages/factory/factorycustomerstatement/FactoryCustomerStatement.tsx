import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft } from "lucide-react";
import { CustomerStatementExports } from "./CustomerStatementExports";
import { PageHeader } from "@/components/PageHeader";
import { fmtMoney } from "./statementHelpers";
import { useFactoryCustomerStatementState } from "./useFactoryCustomerStatementState";
import { FactoryCustomerStatementSection, FactoryCustomerPriceListTab } from "./FactoryCustomerStatementSection";
import { FactoryCustomerStatementFilters, FactoryCustomerStatementTab } from "./FactoryCustomerStatementTab";
import { FactoryHubAccessState } from "../FactoryHubAccessState";
import { labelled } from "../shared/factoryA11yProps";

const BACK_BUTTON = { variant: "ghost", size: "icon", ...labelled("Back", "button-back") } as const;

export default function FactoryCustomerStatement() {
  const model = useFactoryCustomerStatementState();

  const statementError = model.statementQuery.isError && (
    <ErrorState
      title="Could not load the customer statement"
      description={model.statement ? "Showing the last loaded statement." : model.statementQuery.error?.message}
      actionLabel="Retry"
      onAction={() => void model.statementQuery.refetch()}
      actionPending={model.statementQuery.isFetching}
    />
  );

  if (!model.statement) {
    const buildStatementResult = () => (
      <div className="space-y-4 sm:p-6">
        <PageHeader
          title="Customer Statement"
          onBack={() => model.navigate("/factory/customers")}
          backButtonTestId="button-back"
        />
        {model.showStatementTab && model.hasFilters && (
          <FactoryCustomerStatementFilters
            filterDestination={model.filterDestination}
            setFilterDestination={model.setFilterDestination}
            filterDateFrom={model.filterDateFrom}
            filterDateTo={model.filterDateTo}
            setFilterDateFrom={model.setFilterDateFrom}
            setFilterDateTo={model.setFilterDateTo}
            hasFilters={model.hasFilters}
          />
        )}
        {model.statementQuery.isLoading && <LoadingState title="Loading customer statement…" />}
        {statementError}
        {model.statementQuery.isSuccess && model.statementQuery.data === null && (
          <EmptyState title="Customer not found" data-testid="text-not-found" />
        )}
      </div>
    );
    return buildStatementResult();
  }

  const { customer, currentBalance, currentBalanceSide, openingBalance, openingBalanceSide } = model.statement;
  const hasOpeningBalance = Number(openingBalance || 0) !== 0;

  const statementFilters = {
    filterDestination: model.filterDestination,
    setFilterDestination: model.setFilterDestination,
    filterDateFrom: model.filterDateFrom,
    filterDateTo: model.filterDateTo,
    setFilterDateFrom: model.setFilterDateFrom,
    setFilterDateTo: model.setFilterDateTo,
  };
  return (
    <div className="flex h-full flex-col overflow-y-auto sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <Button {...BACK_BUTTON} onClick={() => model.navigate("/factory/customers")}>
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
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
        {model.showStatementTab && (
          <CustomerStatementExports
            customerId={model.customerId}
            filterDateFrom={model.filterDateFrom}
            filterDateTo={model.filterDateTo}
            filterDestination={model.filterDestination}
          />
        )}
      </div>

      {statementError}

      {/* Balance cards */}
      {model.showStatementTab && (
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
          {renderOpeningBalance(hasOpeningBalance, openingBalance, openingBalanceSide)}
          <div className="rounded-xl border p-4">
            <p className="text-xs text-muted-foreground mb-1">Total Invoices</p>
            <p className="text-2xl font-bold" data-testid="text-total-invoices">
              {model.statement.invoices.length}
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      {!model.accessReady ? (
        <FactoryHubAccessState query={model.accessQuery} companyId={model.companyId} className="m-0" />
      ) : model.activeCustomerTab ? (
        <Tabs
          value={model.activeCustomerTab}
          onValueChange={(value) => model.setRequestedCustomerTab(value as "statement" | "pricelist")}
          className="flex-1"
        >
          <TabsList className="mb-4" aria-label="Customer statement sections">
            {model.showStatementTab && (
              <TabsTrigger value="statement" data-testid="tab-statement">
                Statement
              </TabsTrigger>
            )}
            {model.showPriceListTab && (
              <TabsTrigger value="pricelist" data-testid="tab-pricelist">
                Price List
                {(model.priceListQuery.data?.length ?? 0) > 0 && (
                  <Badge
                    variant="secondary"
                    className="ms-2 text-[11px] no-default-hover-elevate no-default-active-elevate"
                  >
                    {model.priceListQuery.data?.length}
                  </Badge>
                )}
              </TabsTrigger>
            )}
          </TabsList>

          {/* ─── Statement Tab ─── */}
          {model.showStatementTab && (
            <FactoryCustomerStatementTab
              {...statementFilters}
              hasFilters={model.hasFilters}
              filteredHistory={model.filteredHistory}
              statement={model.statement}
              totals={model.totals}
              statementRules={model.statementRules}
              formatDisplayDate={model.formatDisplayDate}
              navigate={model.navigate}
              recordChanges={model.recordChanges}
              rowNotes={model.rowNotes}
              saveRowNote={model.saveRowNote}
              savingRowNote={model.savingRowNote}
              setRowNotes={model.setRowNotes}
              draftNote={model.draftNote}
              setDraftNote={model.setDraftNote}
              saveNoteMutation={model.saveNoteMutation}
            />
          )}

          {/* ─── Price List Tab ─── */}
          {model.showPriceListTab && (
            <TabsContent value="pricelist">
              <FactoryCustomerPriceListTab
                addPriceDestination={model.addPriceDestination}
                deletePriceMutation={model.deletePriceMutation}
                fileInputRef={model.fileInputRef}
                handleExcelUpload={model.handleExcelUpload}
                handlePriceListTemplateDownload={model.handlePriceListTemplateDownload}
                handleSavePrices={model.handleSavePrices}
                hasPriceEdits={model.hasPriceEdits}
                newDestination={model.newDestination}
                priceDestination={model.priceDestination}
                priceDestinationsQuery={model.priceDestinationsQuery}
                recordChanges={model.recordChanges}
                savePricesMutation={model.savePricesMutation}
                selectPriceDestination={model.selectPriceDestination}
                setNewDestination={model.setNewDestination}
              />

              <FactoryCustomerStatementSection
                deletePriceMutation={model.deletePriceMutation}
                handleSavePrices={model.handleSavePrices}
                newCode={model.newCode}
                newPrice={model.newPrice}
                priceDestination={model.priceDestination}
                priceDestinationsQuery={model.priceDestinationsQuery}
                priceEdits={model.priceEdits}
                priceListQuery={model.priceListQuery}
                recordChanges={model.recordChanges}
                savePricesMutation={model.savePricesMutation}
                setNewCode={model.setNewCode}
                setNewPrice={model.setNewPrice}
                setPriceEdits={model.setPriceEdits}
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
        <RestrictedTabsState />
      )}
    </div>
  );
}

function renderOpeningBalance(hasOpeningBalance: boolean, openingBalance: number, openingBalanceSide: string) {
  return (
    hasOpeningBalance && (
      <div className="rounded-xl border p-4">
        <p className="text-xs text-muted-foreground mb-1">Opening Balance</p>
        <p className="text-xl font-semibold font-mono" data-testid="text-opening-balance">
          {fmtMoney(Number(openingBalance || 0))}
        </p>
        <Badge variant="outline" className="mt-1 text-xs">
          {openingBalanceSide}
        </Badge>
      </div>
    )
  );
}
