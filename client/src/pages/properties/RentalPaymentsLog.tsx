import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { formatMoneyNumber, formatMoneyDisplay } from "@/lib/moneyDisplay";
import { PropertiesPaymentsPremium } from "./property-rental/components/PropertiesPaymentsPremium";
import { RentalPaymentDeleteDialog } from "./property-rental/components/RentalPaymentDeleteDialog";
import "./property-rental/propertiesPaymentsPremium.css";
import "./property-rental/propertiesPaymentsRecords.css";
import { PaymentsReconciliation } from "./property-rental/components/PaymentsReconciliation";
import { type Props } from "./RentalPaymentsLogModel";
import { useRentalPaymentsLogState } from "./useRentalPaymentsLogState";
import { RentalPaymentsLogRow } from "./RentalPaymentsLogRow";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
export type { PaymentRow } from "./RentalPaymentsLogModel";

/** Count, amount and tenant cards of the Factory/ERP Payments Log; they follow the visible rows. */
function PaymentsLogSummary({
  testIdPrefix,
  unavailable,
  count,
  total,
  uniqueTenants,
}: {
  testIdPrefix: string;
  unavailable: boolean;
  count: number;
  total: number;
  uniqueTenants: number;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">TOTAL PAYMENTS</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold" data-testid={`stat-${testIdPrefix}-total-payments`}>
            {unavailable ? "Unavailable" : count}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">TOTAL AMOUNT RECEIVED</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className="text-2xl font-bold text-success-soft-foreground"
            data-testid={`stat-${testIdPrefix}-total-amount`}
          >
            {unavailable ? "Unavailable" : formatMoneyNumber(total)}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">UNIQUE TENANTS</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{unavailable ? "Unavailable" : uniqueTenants}</div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function RentalPaymentsLog({ rentalModule, testIdPrefix }: Props) {
  const state = useRentalPaymentsLogState({ rentalModule, testIdPrefix });
  const {
    selectedCompany,
    recordChanges,
    cardTableProps,
    setDeleteTarget,
    deleteTarget,
    reconciliation,
    setReconciliation,
    isPropertiesPayments,
    isHassanProperties,
    paymentsError,
    payments,
    isLoading,
    filtered,
    columnRuleControls,
    columnRulesActive,
    search,
    setSearch,
    period,
    setPeriod,
    selectedUnit,
    setSelectedUnit,
    selectedTenant,
    setSelectedTenant,
    unitOptions,
    tenantOptions,
    deleteMutation,
    isFullHistory,
    reconciliationReady,
    total,
    clipboardIsUsd,
    fullHistoryIsUsd,
    displayedFigure,
    SectionIcon,
    header,
  } = state;
  if (isPropertiesPayments) {
    const amountDisplay = paymentDisplay(state);
    const paymentFilters = {
      search,
      onSearchChange: setSearch,
      period,
      onPeriodChange: setPeriod,
      selectedUnit,
      onUnitChange: setSelectedUnit,
      selectedTenant,
      onTenantChange: setSelectedTenant,
    };
    return (
      <div className="space-y-4" data-testid={`page-${testIdPrefix}-payments-log`}>
        {header}
        {isHassanProperties && (
          <PaymentsReconciliation
            payments={payments}
            companyId={selectedCompany?.id}
            isLoading={isLoading}
            isError={paymentsError}
            onReconciliationChange={setReconciliation}
          />
        )}
        <PropertiesPaymentsPremium
          payments={filtered}
          totalRecords={payments.length}
          isLoading={isLoading}
          isError={paymentsError}
          {...paymentFilters}
          unitOptions={unitOptions}
          tenantOptions={tenantOptions}
          totalAmount={amountDisplay}
          amountLabel={isFullHistory ? "Reconciled account balances (USD)" : "Voucher-backed cash received (USD)"}
          onDelete={recordChanges.allowed ? setDeleteTarget : undefined}
          columnRuleControls={columnRuleControls}
          columnRulesActive={columnRulesActive}
        />
        {!clipboardIsUsd && (
          <p className="text-xs text-warning-soft-foreground">
            Payments contain non-USD or unverified currencies. No unconverted combined USD total is shown; USD
            copy/export requires verified currency evidence.
          </p>
        )}
        <RentalPaymentDeleteDialog
          payment={deleteTarget}
          module={rentalModule}
          pending={deleteMutation.isPending}
          onClose={() => setDeleteTarget(null)}
          onConfirm={(id) => deleteMutation.mutateAsync(id)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid={`page-${testIdPrefix}-payments-log`}>
      {header}
      <DataTableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search tenant, unit, notes…"
        searchTestId={`input-${testIdPrefix}-payments-search`}
        className="mb-0"
      />
      {columnRuleControls}

      {paymentsError && (
        <div className="rounded-md border border-destructive p-3 text-sm text-destructive" role="alert">
          Could not retrieve the complete payment history. Totals are unavailable; no accounting data has been changed.
        </div>
      )}

      <PaymentsLogSummary
        testIdPrefix={testIdPrefix}
        unavailable={paymentsError}
        count={filtered.length}
        total={total}
        uniqueTenants={new Set(filtered.map((p) => p.tenantName).filter(Boolean)).size}
      />

      {/* Payments table */}
      <Card>
        <CardContent className="p-0">
          <div className="table-responsive">
            {isLoading ? (
              <LoadingState title="Loading payments…" />
            ) : paymentsError ? (
              <ErrorState title="Payment history could not be loaded. Please retry." />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={SectionIcon}
                title={payments.length === 0 ? "No payments recorded yet." : "No payments match the search."}
              />
            ) : (
              <MobileCardsTable
                className="w-full text-sm"
                {...cardTableProps}
                data-testid={`table-${testIdPrefix}-payments`}
              >
                <thead className="sticky top-0 z-30 bg-muted border-b">
                  <tr>
                    <th className="text-start px-3 py-2 font-semibold">Date</th>
                    <th className="text-start px-3 py-2 font-semibold">Client Name</th>
                    <th className="text-start px-3 py-2 font-semibold">Unit</th>
                    <th className="text-end px-3 py-2 font-semibold">Amount</th>
                    <th className="text-start px-3 py-2 font-semibold">For Month</th>
                    <th className="text-start px-3 py-2 font-semibold">Notes</th>
                    <th className="text-start px-3 py-2 font-semibold">Daybook</th>
                    <th className="w-10">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <DirectoryChunks
                  table
                  columns={8}
                  count={filtered.length}
                  render={(start, end) =>
                    filtered
                      .slice(start, end)
                      .map((p, offset) => (
                        <RentalPaymentsLogRow
                          key={p.id}
                          p={p}
                          striped={(start + offset) % 2 === 1}
                          rentalModule={rentalModule}
                          canChange={recordChanges.allowed}
                          onDelete={setDeleteTarget}
                        />
                      ))
                  }
                />
                <tfoot className="sticky bottom-0 z-20 border-t-2 bg-muted/30">
                  <tr>
                    <td className="px-3 py-2 font-bold" colSpan={3}>
                      TOTAL
                    </td>
                    <td
                      className="px-3 py-2 text-end tabular-nums font-bold text-success-soft-foreground"
                      data-testid={`footer-${testIdPrefix}-total-amount`}
                    >
                      {formatMoneyNumber(total)}
                    </td>
                    <td colSpan={4}></td>
                  </tr>
                </tfoot>
              </MobileCardsTable>
            )}
          </div>
        </CardContent>
      </Card>

      <RentalPaymentDeleteDialog
        payment={deleteTarget}
        module={rentalModule}
        pending={deleteMutation.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={(id) => deleteMutation.mutateAsync(id)}
      />
    </div>
  );
}
function paymentDisplay({
  paymentsError,
  clipboardIsUsd,
  isFullHistory,
  reconciliationReady,
  fullHistoryIsUsd,
  reconciliation,
  displayedFigure,
}: ReturnType<typeof useRentalPaymentsLogState>) {
  const amountDisplay = paymentsError
    ? "Unavailable"
    : !clipboardIsUsd
      ? "Mixed or unverified currencies — see entries"
      : isFullHistory
        ? reconciliationReady && fullHistoryIsUsd && reconciliation?.reconciled != null
          ? formatMoneyDisplay(reconciliation.reconciled / 100, { currency: "USD" })
          : "Verifying…"
        : formatMoneyDisplay(displayedFigure.amount, { currency: displayedFigure.currency });
  return amountDisplay;
}
