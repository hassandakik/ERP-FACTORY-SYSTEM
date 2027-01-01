import { Building2, CalendarDays, CheckCircle2, Coins, ReceiptText, UsersRound, type LucideIcon } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { Card } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type PaymentsPeriod, type Props } from "./PropertiesPaymentsPremiumModel";
import { propertiesPaymentColumns } from "./propertiesPaymentColumns";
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
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="group" aria-label={t("properties.paymentOverview")}>
      <StatCard
        filled
        compact
        title={t("properties.totalPayments")}
        value={
          <span data-testid="stat-prop-rental-total-payments">{isError ? t("properties.unavailable") : count}</span>
        }
        icon={ReceiptText}
      />
      <StatCard
        filled
        compact
        tone="success"
        title={amountLabel}
        value={<span data-testid="stat-prop-rental-total-amount">{totalAmount}</span>}
        icon={Coins}
      />
      <StatCard
        filled
        compact
        tone="info"
        title={t("properties.uniqueTenants")}
        value={isError ? t("properties.unavailable") : uniqueTenants}
        icon={UsersRound}
      />
    </div>
  );
}

/** One toolbar dropdown with its icon inside the control. */
function PaymentFilterSelect({
  icon: Icon,
  label,
  testId,
  value,
  onChange,
  options,
}: {
  icon: LucideIcon;
  label: string;
  testId: string;
  value: string;
  onChange: (value: string) => void;
  options: Props["unitOptions"];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} data-testid={testId} className="gap-2 [&>span]:flex-1 [&>span]:text-start">
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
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

  const renderPayments = () =>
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
      <DataTable
        columns={propertiesPaymentColumns(t, onDelete)}
        rows={payments}
        rowKey={(p) => p.id}
        rowProps={(p) => ({ "data-testid": `row-payment-${p.id}` })}
        maxHeight="62vh"
        wrapperClassName="rounded-none border-0"
        data-testid="table-prop-rental-payments"
      />
    );
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="properties-payments-premium">
      <PaymentsSummaryStats
        count={payments.length}
        uniqueTenants={uniqueTenants}
        isError={isError}
        totalAmount={totalAmount}
        amountLabel={amountLabel}
      />

      <div
        className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-[1.5fr_1fr_1fr_1fr]"
        role="search"
        aria-label={t("properties.filterPaymentHistory")}
      >
        <SearchField
          wrapperClassName="col-span-2 md:col-span-3 xl:col-span-1"
          value={search}
          onValueChange={onSearchChange}
          placeholder={t("properties.searchTenantUnit")}
          aria-label={t("properties.searchPaymentHistory")}
          data-testid="input-prop-rental-payments-search"
        />
        <PaymentFilterSelect
          icon={CalendarDays}
          label={t("properties.paymentDateRange")}
          testId="select-properties-payments-period"
          value={period}
          onChange={(value) => onPeriodChange(value as PaymentsPeriod)}
          options={[
            { value: "all", label: t("properties.allTime") },
            { value: "30days", label: t("properties.last30Days") },
            { value: "month", label: t("properties.thisMonth") },
            { value: "year", label: t("properties.year") },
          ]}
        />
        <PaymentFilterSelect
          icon={Building2}
          label={t("properties.filterUnit")}
          testId="select-properties-payments-unit"
          value={selectedUnit}
          onChange={onUnitChange}
          options={[{ value: "all", label: t("properties.allUnits") }, ...unitOptions]}
        />
        <PaymentFilterSelect
          icon={UsersRound}
          label={t("properties.filterTenant")}
          testId="select-properties-payments-tenant"
          value={selectedTenant}
          onChange={onTenantChange}
          options={[{ value: "all", label: t("properties.allTenants") }, ...tenantOptions]}
        />
      </div>

      {isError && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive-soft-foreground"
        >
          {t("properties.couldNotRetrieve")}
        </p>
      )}
      {columnRuleControls}
      <Card className="overflow-hidden rounded-xl">
        <div className="max-sm:p-2">{renderPayments()}</div>
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/50 px-4 py-3 text-sm font-medium"
          role="status"
          aria-live="polite"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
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
          <span className="flex items-center gap-2 border-s-2 border-success ps-4 max-sm:border-s-0 max-sm:ps-0">
            {tNode("properties.totalAmount", {
              totalAmount: <strong className="text-lg tabular-nums text-success-soft-foreground">{totalAmount}</strong>,
            })}
          </span>
        </div>
      </Card>
    </div>
  );
}
