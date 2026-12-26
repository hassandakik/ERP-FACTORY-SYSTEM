import type { Customer } from "@/pages/factory/factorycustomers/types";
// Extracted from ./FactoryCustomers.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { drCrClass } from "@/lib/formatNumber";
import { DataTable } from "@/components/ui/data-table";

import { ChevronDown, Columns3, FileText, Pencil, RefreshCw, SlidersHorizontal, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useFactoryCustomersState } from "./useFactoryCustomersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

/** The first letters of the first two words of a name. */
function initials(name: string | null | undefined) {
  return (name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
}

export function FactoryCustomersSection({
  formatCashAmount,
  navigate,
  openEdit,
  pagedCustomers,
  prefs,
  recordChanges,
  search,
  setDeletingCustomer,
  showActionsColumn,
  showBalanceColumn,
  noRuleMatches,
  zeroBalanceCount,
}: { noRuleMatches?: boolean } & Pick<
  ReturnType<typeof useFactoryCustomersState>,
  | "formatCashAmount"
  | "navigate"
  | "openEdit"
  | "pagedCustomers"
  | "prefs"
  | "recordChanges"
  | "search"
  | "setDeletingCustomer"
  | "showActionsColumn"
  | "showBalanceColumn"
  | "zeroBalanceCount"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm dark:border-blue-400/20 dark:bg-slate-950/40">
      <div className="table-responsive">
        <DataTable
          columns={[
            {
              id: "name",
              header: t("factory-sales.name"),
              className: "py-3 font-medium sm:py-3",
              cellProps: (customer) => ({ "data-testid": `text-customer-name-${customer.id}` }),
              cell: (customer) => (
                <div className="flex items-center gap-3">
                  <div
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-xs font-bold text-blue-600 dark:bg-blue-400/15 dark:text-blue-300"
                  >
                    {initials(customer.legalName)}
                  </div>
                  <div className="min-w-0">
                    <button
                      className="text-start font-semibold text-foreground hover:underline"
                      onClick={() => navigate(`/factory/customers/${customer.id}`)}
                      data-testid={`button-open-statement-${customer.id}`}
                    >
                      {customer.legalName}
                    </button>
                    {customer.phone && <p className="mt-0.5 text-xs text-muted-foreground">{customer.phone}</p>}
                  </div>
                </div>
              ),
            },
            showBalanceColumn && {
              id: "balance",
              header: t("factory-sales.balance"),
              numeric: true,
              className: "py-3 font-mono sm:py-3",
              cell: (customer) =>
                customer.balance !== undefined ? (
                  <CreditBalanceSection
                    customer={{ ...customer, balance: customer.balance }}
                    formatCashAmount={formatCashAmount}
                  />
                ) : (
                  "—"
                ),
            },
            showActionsColumn && {
              id: "actions",
              header: "",
              label: t("factory-sales.actions"),
              headerClassName: "text-end w-[144px]",
              className: "py-3 sm:py-3",
              phone: "actions",
              cell: (customer) => (
                <div className="flex items-center justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => navigate(`/factory/invoicing?tab=proformas&customerId=${customer.id}`)}
                    title={t("factory-sales.viewProformas")}
                    aria-label={t("factory-sales.viewProformasFor", { legalName: String(customer.legalName) })}
                    className="h-9 w-9 rounded-xl border border-border/60 hover:border-blue-400/60 hover:text-blue-500"
                    data-testid={`button-proformas-customer-${customer.id}`}
                  >
                    <FileText className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => openEdit(customer)}
                    disabled={!recordChanges.allowed}
                    title={recordChanges.reason ?? t("factory-sales.editCustomer")}
                    aria-label={
                      recordChanges.reason ?? t("factory-sales.edit3", { legalName: String(customer.legalName) })
                    }
                    className="h-9 w-9 rounded-xl border border-border/60 hover:border-blue-400/60 hover:text-blue-500"
                    data-testid={`button-edit-customer-${customer.id}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <div className="w-px h-5 bg-border mx-0.5" />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeletingCustomer(customer)}
                    disabled={!recordChanges.allowed}
                    title={recordChanges.reason ?? t("factory-sales.deleteCustomer")}
                    aria-label={
                      recordChanges.reason ?? t("factory-sales.delete2", { legalName: String(customer.legalName) })
                    }
                    className="h-9 w-9 rounded-xl border border-destructive/20 text-destructive hover:border-destructive/50 hover:bg-destructive/10"
                    data-testid={`button-delete-customer-${customer.id}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ),
            },
          ]}
          rows={pagedCustomers}
          rowKey={(customer) => customer.id}
          emptyMessage={
            noRuleMatches
              ? t("factory-sales.noCustomersMatchThe")
              : search
                ? t("factory-sales.noCustomersMatchYour")
                : zeroBalanceCount > 0
                  ? t("factory-sales.allCustomersCurrentlyHave")
                  : t("factory-sales.noCustomersYet")
          }
          rowProps={(customer) => ({
            className: "hover:bg-blue-500/5 dark:hover:bg-blue-500/10",
            "data-testid": `row-customer-${customer.id}`,
          })}
          density={prefs.density}
          wrapperClassName="border-0 rounded-none dark:border-0"
        />
      </div>
    </div>
  );
}

export function FactoryCustomersSection2({
  balanceFilter,
  exportVisibleCustomers,
  refetchCustomers,
  setBalanceFilter,
  setColumnVisible,
  setPage,
  showActionsColumn,
  showBalanceColumn,
}: Pick<
  ReturnType<typeof useFactoryCustomersState>,
  | "balanceFilter"
  | "exportVisibleCustomers"
  | "refetchCustomers"
  | "setBalanceFilter"
  | "setColumnVisible"
  | "setPage"
  | "showActionsColumn"
  | "showBalanceColumn"
>) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-2 rounded-xl"
            data-testid="button-customer-balance-filter"
          >
            <SlidersHorizontal className="h-4 w-4" /> {t("factory-sales.filters")}{" "}
            <ChevronDown className="h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{t("factory-sales.balanceSide")}</DropdownMenuLabel>
          <DropdownMenuItem
            onSelect={() => {
              setBalanceFilter("all");
              setPage(1);
            }}
          >
            {tNode("factory-sales.allBalances", { value: balanceFilter === "all" ? "✓" : "" })}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              setBalanceFilter("Dr");
              setPage(1);
            }}
          >
            {tNode("factory-sales.debitBalances", { value: balanceFilter === "Dr" ? "✓" : "" })}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              setBalanceFilter("Cr");
              setPage(1);
            }}
          >
            {tNode("factory-sales.creditBalances", { value: balanceFilter === "Cr" ? "✓" : "" })}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-9 gap-2 rounded-xl" data-testid="button-customer-columns">
            <Columns3 className="h-4 w-4" /> {t("factory-sales.columns2")} <ChevronDown className="h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{t("factory-sales.visibleColumnsSaved")}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked disabled>
            {t("factory-sales.name")}
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={showBalanceColumn}
            onCheckedChange={(checked) => setColumnVisible("balance", checked)}
          >
            {t("factory-sales.balance")}
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={showActionsColumn}
            onCheckedChange={(checked) => setColumnVisible("actions", checked)}
          >
            {t("factory-sales.actions")}
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ExportButton
        kind="csv"
        size="sm"
        className="h-9 rounded-xl"
        onClick={exportVisibleCustomers}
        data-testid="button-export-customers"
      />
      <Button
        variant="outline"
        size="icon"
        className="h-9 w-9 rounded-xl"
        onClick={() => void refetchCustomers()}
        title={t("factory-sales.refreshCustomers")}
        aria-label={t("factory-sales.refreshCustomers")}
        data-testid="button-refresh-customers"
      >
        <RefreshCw className="h-4 w-4" />
      </Button>
    </div>
  );
}

function CreditBalanceSection({
  customer,
  formatCashAmount,
}: {
  customer: Customer & { balance: number };
  formatCashAmount: (amount: string | number | null | undefined) => string;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <span
      className={`text-sm font-bold tabular-nums ${Math.abs(customer.balance) <= 0.001 ? "text-muted-foreground" : drCrClass(customer.balanceSide)}`}
      data-testid={`text-customer-balance-${customer.id}`}
      title={
        customer.balanceSide?.toUpperCase() === "CR"
          ? t("factory-sales.creditBalance")
          : t("factory-sales.debitBalance")
      }
      aria-label={t("factory-sales.balance2", {
        balance: String(formatCashAmount(customer.balance)),
        value: String(
          customer.balanceSide?.toUpperCase() === "CR" ? t("factory-sales.credit2") : t("factory-sales.debit")
        ),
      })}
    >
      {formatCashAmount(customer.balance)}
    </span>
  );
}
