import { Building2, CalendarDays, CheckCircle2, Coins, ReceiptText, UsersRound } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type PaymentsPeriod, type Props } from "./PropertiesPaymentsPremiumModel";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { PropertiesPaymentRow } from "./PropertiesPaymentRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertiesCatalog } from "@/i18n/catalog/properties";
import { propertyRentalText } from "@/i18n/catalog/property-rental";
export type { PaymentsPeriod } from "./PropertiesPaymentsPremiumModel";

/** The three Payments Log overview cards; counts follow the visible rows. */
function PaymentsSummaryStats({
  count,
  uniqueTenants,
  isError,
  totalAmount,
  amountLabel,
}: {
  count: number;
  uniqueTenants: number;
  isError: boolean;
  totalAmount: string;
  amountLabel: string;
}) {
  const { t } = useModuleTranslation(propertiesCatalog);
  return (
    <div className="properties-payments-summary" aria-label={t("properties.paymentOverview")}>
      <div className="properties-payments-stat properties-payments-stat--purple">
        <div className="properties-payments-stat-icon">
          <ReceiptText className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="properties-payments-stat-copy">
          <span>{t("properties.totalPayments")}</span>
          <strong data-testid="stat-prop-rental-total-payments">{isError ? t("properties.unavailable") : count}</strong>
        </div>
      </div>
      <div className="properties-payments-stat properties-payments-stat--green">
        <div className="properties-payments-stat-icon">
          <Coins className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="properties-payments-stat-copy">
          <span>{amountLabel}</span>
          <strong data-testid="stat-prop-rental-total-amount">{totalAmount}</strong>
        </div>
      </div>
      <div className="properties-payments-stat properties-payments-stat--blue">
        <div className="properties-payments-stat-icon">
          <UsersRound className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="properties-payments-stat-copy">
          <span>{t("properties.uniqueTenants")}</span>
          <strong>{isError ? t("properties.unavailable") : uniqueTenants}</strong>
        </div>
      </div>
    </div>
  );
}

export function PropertiesPaymentsPremium({
  payments,
  totalRecords,
  isLoading,
  isError,
  search,
  onSearchChange,
  period,
  onPeriodChange,
  selectedUnit,
  onUnitChange,
  selectedTenant,
  onTenantChange,
  unitOptions,
  tenantOptions,
  totalAmount,
  amountLabel,
  onDelete,
  columnRuleControls,
  columnRulesActive = false,
}: Props) {
  const { t, tNode } = useModuleTranslation(propertiesCatalog);
  const uniqueTenants = new Set(payments.map((p) => p.tenantName).filter(Boolean)).size;
  const isFiltered =
    Boolean(search.trim()) ||
    period !== "all" ||
    selectedUnit !== "all" ||
    selectedTenant !== "all" ||
    columnRulesActive;

  const renderPropertiesPaymentRow = () =>
    isLoading ? (
      <LoadingState title={t("properties.loadingPayments")} />
    ) : isError ? (
      <ErrorState title={t("properties.paymentHistoryCould")} />
    ) : payments.length === 0 ? (
      <EmptyState
        icon={ReceiptText}
        title={totalRecords === 0 ? t("properties.noPaymentsRecorded") : t("properties.noPaymentsMatch")}
      />
    ) : (
      <MobileCardsTable
        data-mobile-card-density="compact"
        className="properties-payments-table"
        data-testid="table-prop-rental-payments"
      >
        <DateSection />
        <DirectoryChunks
          table
          columns={9}
          count={payments.length}
          render={(start, end) =>
            payments.slice(start, end).map((p) => <PropertiesPaymentRow key={p.id} p={p} onDelete={onDelete} />)
          }
        />
      </MobileCardsTable>
    );
  return (
    <div className="properties-payments-premium" data-testid="properties-payments-premium">
      <PaymentsSummaryStats
        count={payments.length}
        uniqueTenants={uniqueTenants}
        isError={isError}
        totalAmount={totalAmount}
        amountLabel={amountLabel}
      />

      <div className="properties-payments-toolbar" role="search" aria-label={t("properties.filterPaymentHistory")}>
        <SearchField
          wrapperClassName="properties-payments-search"
          value={search}
          onValueChange={onSearchChange}
          placeholder={t("properties.searchTenantUnit")}
          aria-label={t("properties.searchPaymentHistory")}
          data-testid="input-prop-rental-payments-search"
        />
        <div className="properties-payments-select">
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
          <Select value={period} onValueChange={(value) => onPeriodChange(value as PaymentsPeriod)}>
            <SelectTrigger
              aria-label={t("properties.paymentDateRange")}
              data-testid="select-properties-payments-period"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("properties.allTime")}</SelectItem>
              <SelectItem value="30days">{t("properties.last30Days")}</SelectItem>
              <SelectItem value="month">{t("properties.thisMonth")}</SelectItem>
              <SelectItem value="year">{t("properties.year")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="properties-payments-select">
          <Building2 className="h-4 w-4" aria-hidden="true" />
          <Select value={selectedUnit} onValueChange={onUnitChange}>
            <SelectTrigger aria-label={t("properties.filterUnit")} data-testid="select-properties-payments-unit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("properties.allUnits")}</SelectItem>
              {unitOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="properties-payments-select">
          <UsersRound className="h-4 w-4" aria-hidden="true" />
          <Select value={selectedTenant} onValueChange={onTenantChange}>
            <SelectTrigger aria-label={t("properties.filterTenant")} data-testid="select-properties-payments-tenant">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("properties.allTenants")}</SelectItem>
              {tenantOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {isError && (
        <p role="alert" className="properties-payments-error">
          {t("properties.couldNotRetrieve")}
        </p>
      )}
      {columnRuleControls}
      <div className="properties-payments-table-shell">
        <div className="properties-payments-table-scroll" data-horizontal-scroll="true">
          {renderPropertiesPaymentRow()}
        </div>
        <div className="properties-payments-footer" role="status" aria-live="polite">
          <span className="properties-payments-records">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            {isLoading ? (
              propertyRentalText("property-rental.loadingRecords")
            ) : isError ? (
              propertyRentalText("property-rental.historyUnavailable")
            ) : (
              <>
                {tNode("properties.allRecordsLoaded", {
                  count: <strong>{payments.length}</strong>,
                  value: isFiltered ? `${t("properties.matching")} ` : "",
                })}
              </>
            )}
          </span>
          <span className="properties-payments-total">
            {tNode("properties.totalAmount", { totalAmount: <strong>{totalAmount}</strong> })}
          </span>
        </div>
      </div>
    </div>
  );
}

function DateSection() {
  const { t } = useModuleTranslation(propertiesCatalog);
  return (
    <thead>
      <tr>
        <th scope="col">{t("properties.date")}</th>
        <th scope="col">{t("properties.clientTenant")}</th>
        <th scope="col">{t("properties.unit")}</th>
        <th scope="col" className="properties-payments-right">
          {t("properties.cashReceived")}
        </th>
        <th scope="col">{t("properties.forMonth")}</th>
        <th scope="col">{t("properties.notes")}</th>
        <th scope="col">{t("properties.daybook")}</th>
        <th scope="col">
          <span className="sr-only">{t("properties.actions")}</span>
        </th>
      </tr>
    </thead>
  );
}
