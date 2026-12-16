import { Building2, CalendarDays, CheckCircle2, Coins, ReceiptText, UsersRound } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type PaymentsPeriod, type Props } from "./PropertiesPaymentsPremiumModel";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { PropertiesPaymentRow } from "./PropertiesPaymentRow";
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
  return (
    <div className="properties-payments-summary" aria-label="Payment overview">
      <div className="properties-payments-stat properties-payments-stat--purple">
        <div className="properties-payments-stat-icon">
          <ReceiptText className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="properties-payments-stat-copy">
          <span>Total Payments</span>
          <strong data-testid="stat-prop-rental-total-payments">{isError ? "Unavailable" : count}</strong>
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
          <span>Unique Tenants</span>
          <strong>{isError ? "Unavailable" : uniqueTenants}</strong>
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
  const uniqueTenants = new Set(payments.map((p) => p.tenantName).filter(Boolean)).size;
  const isFiltered =
    Boolean(search.trim()) ||
    period !== "all" ||
    selectedUnit !== "all" ||
    selectedTenant !== "all" ||
    columnRulesActive;

  return (
    <div className="properties-payments-premium" data-testid="properties-payments-premium">
      <PaymentsSummaryStats
        count={payments.length}
        uniqueTenants={uniqueTenants}
        isError={isError}
        totalAmount={totalAmount}
        amountLabel={amountLabel}
      />

      <div className="properties-payments-toolbar" role="search" aria-label="Filter payment history">
        <SearchField
          wrapperClassName="properties-payments-search"
          value={search}
          onValueChange={onSearchChange}
          placeholder="Search tenant, unit, notes, voucher…"
          aria-label="Search payment history"
          data-testid="input-prop-rental-payments-search"
        />
        <div className="properties-payments-select">
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
          <Select value={period} onValueChange={(value) => onPeriodChange(value as PaymentsPeriod)}>
            <SelectTrigger aria-label="Payment date range" data-testid="select-properties-payments-period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Time</SelectItem>
              <SelectItem value="30days">Last 30 Days</SelectItem>
              <SelectItem value="month">This Month</SelectItem>
              <SelectItem value="year">This Year</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="properties-payments-select">
          <Building2 className="h-4 w-4" aria-hidden="true" />
          <Select value={selectedUnit} onValueChange={onUnitChange}>
            <SelectTrigger aria-label="Filter by unit" data-testid="select-properties-payments-unit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Units</SelectItem>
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
            <SelectTrigger aria-label="Filter by tenant" data-testid="select-properties-payments-tenant">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Tenants</SelectItem>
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
          Could not retrieve the complete payment history. Totals are unavailable; no accounting data has been changed.
        </p>
      )}

      {columnRuleControls}
      <div className="properties-payments-table-shell">
        <div className="properties-payments-table-scroll" data-horizontal-scroll="true">
          {isLoading ? (
            <LoadingState title="Loading payments…" />
          ) : isError ? (
            <ErrorState title="Payment history could not be loaded. Please retry." />
          ) : payments.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title={totalRecords === 0 ? "No payments recorded yet." : "No payments match the current filters."}
            />
          ) : (
            <MobileCardsTable
              data-mobile-card-density="compact"
              className="properties-payments-table"
              data-testid="table-prop-rental-payments"
            >
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Client / Tenant</th>
                  <th scope="col">Unit</th>
                  <th scope="col" className="properties-payments-right">
                    Cash Received
                  </th>
                  <th scope="col">For Month</th>
                  <th scope="col">Notes</th>
                  <th scope="col">Daybook</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <DirectoryChunks
                table
                columns={9}
                count={payments.length}
                render={(start, end) =>
                  payments.slice(start, end).map((p) => <PropertiesPaymentRow key={p.id} p={p} onDelete={onDelete} />)
                }
              />
            </MobileCardsTable>
          )}
        </div>
        <div className="properties-payments-footer" role="status" aria-live="polite">
          <span className="properties-payments-records">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            {isLoading ? (
              "Loading records…"
            ) : isError ? (
              "History unavailable"
            ) : (
              <>
                All <strong>{payments.length}</strong> {isFiltered ? "matching " : ""}records loaded
              </>
            )}
          </span>
          <span className="properties-payments-total">
            Total Amount: <strong>{totalAmount}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
