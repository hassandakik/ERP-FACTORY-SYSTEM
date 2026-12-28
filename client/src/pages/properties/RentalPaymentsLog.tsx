import { ErrorText } from "@/components/error-help/ErrorText";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { formatMoneyNumber, formatMoneyDisplay } from "@/lib/moneyDisplay";
import { PropertiesPaymentsPremium } from "./property-rental/components/PropertiesPaymentsPremium";
import { RentalPaymentDeleteDialog } from "./property-rental/components/RentalPaymentDeleteDialog";
import "./property-rental/propertiesPaymentsPremium.css";
import "./property-rental/propertiesPaymentsRecords.css";
import { type Props } from "./RentalPaymentsLogModel";
import { useRentalPaymentsLogState } from "./useRentalPaymentsLogState";
import { RentalPaymentsLogRow } from "./RentalPaymentsLogRow";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertiesCatalog, propertiesText } from "@/i18n/catalog/properties";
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
  const { t } = useModuleTranslation(propertiesCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">{t("properties.totalPayments2")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold" data-testid={`stat-${testIdPrefix}-total-payments`}>
            {unavailable ? t("properties.unavailable") : count}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">
            {t("properties.totalPaymentAmount")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className="text-2xl font-bold text-success-soft-foreground"
            data-testid={`stat-${testIdPrefix}-total-amount`}
          >
            {unavailable ? t("properties.unavailable") : formatMoneyNumber(total)}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">{t("properties.uniqueTenants2")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{unavailable ? t("properties.unavailable") : uniqueTenants}</div>
        </CardContent>
      </Card>
    </div>
  );
}

/** Column headings of the payments log. */
function PaymentsLogHeadings() {
  const { t } = useModuleTranslation(propertiesCatalog);
  return (
    <thead className="sticky top-0 z-30 bg-muted border-b">
      <tr>
        <th className="text-start px-3 py-2 font-semibold">{t("properties.date")}</th>
        <th className="text-start px-3 py-2 font-semibold">{t("properties.clientName")}</th>
        <th className="text-start px-3 py-2 font-semibold">{t("properties.unit")}</th>
        <th className="text-end px-3 py-2 font-semibold">{t("properties.amount")}</th>
        <th className="text-start px-3 py-2 font-semibold">{t("properties.forMonth")}</th>
        <th className="text-start px-3 py-2 font-semibold">{t("properties.notes")}</th>
        <th className="text-start px-3 py-2 font-semibold">{t("properties.daybook")}</th>
        <th className="w-10">
          <span className="sr-only">{t("properties.actions")}</span>
        </th>
      </tr>
    </thead>
  );
}

export default function RentalPaymentsLog({ rentalModule, testIdPrefix }: Props) {
  const { t } = useModuleTranslation(propertiesCatalog);
  const state = useRentalPaymentsLogState({ rentalModule, testIdPrefix });
  const {
    recordChanges,
    cardTableProps,
    setDeleteTarget,
    deleteTarget,

    isPropertiesPayments,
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

    total,
    clipboardIsUsd,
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
    const renderPropertiesPaymentsPremium = () => (
      <div className="space-y-4" data-testid={`page-${testIdPrefix}-payments-log`}>
        {header}
        <PropertiesPaymentsPremium
          payments={filtered}
          totalRecords={payments.length}
          isLoading={isLoading}
          isError={paymentsError}
          {...paymentFilters}
          unitOptions={unitOptions}
          tenantOptions={tenantOptions}
          totalAmount={amountDisplay}
          amountLabel={
            isFullHistory
              ? propertiesText("properties.reconciledBalancesUsd")
              : propertiesText("properties.voucherCashUsd")
          }
          onDelete={recordChanges.allowed ? setDeleteTarget : undefined}
          columnRuleControls={columnRuleControls}
          columnRulesActive={columnRulesActive}
        />
        {!clipboardIsUsd && (
          <p className="text-xs text-warning-soft-foreground">{t("properties.paymentsContainNonUsd")}</p>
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
    return renderPropertiesPaymentsPremium();
  }

  return (
    <div className="space-y-4" data-testid={`page-${testIdPrefix}-payments-log`}>
      {header}
      <DataTableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("properties.searchTenantUnitNotes")}
        searchTestId={`input-${testIdPrefix}-payments-search`}
        className="mb-0"
      />
      {columnRuleControls}

      {paymentsError && (
        <ErrorText className="rounded-md border border-destructive p-3 text-sm text-destructive" role="alert">
          {t("properties.couldNotRetrieveThe")}
        </ErrorText>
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
              <LoadingState title={t("properties.loadingPayments")} />
            ) : paymentsError ? (
              <ErrorState title={t("properties.paymentHistoryCouldNot")} />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={SectionIcon}
                title={
                  payments.length === 0 ? t("properties.noPaymentsRecordedYet") : t("properties.noPaymentsMatchThe")
                }
              />
            ) : (
              <MobileCardsTable
                className="w-full text-sm"
                {...cardTableProps}
                data-testid={`table-${testIdPrefix}-payments`}
              >
                <PaymentsLogHeadings />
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
                <PaymentsLogFooter testIdPrefix={testIdPrefix} total={total} />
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
  totalBalance,
  displayedFigure,
}: ReturnType<typeof useRentalPaymentsLogState>) {
  const amountDisplay = isFullHistory
    ? reconciliationReady && totalBalance !== null
      ? formatMoneyDisplay(totalBalance / 100, { currency: "USD" })
      : propertiesText("properties.verifying")
    : paymentsError
      ? propertiesText("properties.unavailable")
      : !clipboardIsUsd
        ? propertiesText("properties.mixedOrUnverifiedCurrencies")
        : formatMoneyDisplay(displayedFigure.amount, { currency: displayedFigure.currency });
  return amountDisplay;
}

function PaymentsLogFooter({ testIdPrefix, total }: { testIdPrefix: string; total: number }) {
  return (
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
  );
}
