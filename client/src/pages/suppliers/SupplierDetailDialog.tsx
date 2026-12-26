/**
 * Supplier detail dialog (KPIs + transactions/purchase-orders tabs).
 *
 * Extracted from Suppliers.tsx during the P1 god-file split. The dialog is
 * purely presentational: queries, company switching, and navigation are
 * owned by the page, which passes data and handlers down. Ledger derivations
 * (date filtering, KPIs, payment hiding, PO totals) come from
 * ./ledgerSummaries so the numbers stay identical to the pre-extraction page.
 */

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Download } from "lucide-react";
import { useSupplierDetailDialogState, type SupplierDetailDialogProps } from "./useSupplierDetailDialogState";
import { SupplierDetailDialogTabsSection } from "./SupplierDetailDialogTabsSection";
import { CentralizedSupplierHistoryPanel } from "./CentralizedSupplierHistoryPanel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";
export type { SupplierDetailDialogProps, SupplierDetailTab } from "./useSupplierDetailDialogState";

/** Destinations found in this supplier's purchases. */
function DestinationFilterOptions({
  destinationOptions,
  hasUnassigned,
}: {
  destinationOptions: [number, string][];
  hasUnassigned: boolean;
}) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <SelectContent>
      <SelectItem value="all">{t("suppliers.allDestinations")}</SelectItem>
      {destinationOptions.map(([id, name]) => (
        <SelectItem key={id} value={String(id)}>
          {name}
        </SelectItem>
      ))}
      {hasUnassigned && <SelectItem value="unassigned">{t("suppliers.unassigned")}</SelectItem>}
    </SelectContent>
  );
}

export function SupplierDetailDialog(props: SupplierDetailDialogProps) {
  const { t, tNode } = useModuleTranslation(suppliersCatalog);
  const {
    canExport,
    companies,
    companyFilter,
    currentBalance,
    dateFilter,
    destinationFilter,
    destinationOptions,
    dialogTab,
    displayedRows,
    exportUnavailableReason,
    filteredLedgerRows,
    formatAmount,
    grandTotal,
    hasUnassigned,
    hiddenCount,
    hidePayments,
    ledgerLoading,
    onClose,
    onCompanyFilterChange,
    onContainerClick,
    onDateFilterChange,
    onDestinationFilterChange,
    onDialogTabChange,
    onExport,
    onPOClick,
    onToggleHidePayments,
    onTransactionClick,
    openingEntry,
    posLoading,
    runningDestinationNet,
    sortedPOs,
    supplier,
    totalPayments,
    totalPurchases,
    totalPurchasesQty,
    txCount,
    unifiedLedger,
  } = useSupplierDetailDialogState(props);

  return (
    <Dialog open={!!supplier} onOpenChange={onClose}>
      <DialogContent className="max-w-5xl w-[95vw] max-h-[90vh] overflow-hidden flex flex-col gap-0 p-0">
        {/* ── Header ─ */}
        <DialogHeader className="px-6 pt-5 pb-4 border-b shrink-0 gap-0">
          {/* Row 1: name + controls */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <DialogTitle className="text-lg font-bold me-auto">{supplier?.legalName}</DialogTitle>
            <Select value={companyFilter} onValueChange={onCompanyFilterChange}>
              <SelectTrigger className="w-40" data-testid="select-company-filter" aria-label={t("suppliers.company")}>
                <SelectValue placeholder={t("suppliers.allCompanies")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("suppliers.allCompanies")}</SelectItem>
                {companies.map((company) => (
                  <SelectItem key={company.id} value={company.id.toString()}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={destinationFilter} onValueChange={onDestinationFilterChange}>
              <SelectTrigger
                className="w-48"
                data-testid="select-destination-filter"
                aria-label={t("suppliers.filterDestinationCompany")}
              >
                <SelectValue placeholder={t("suppliers.allDestinations")} />
              </SelectTrigger>
              <DestinationFilterOptions destinationOptions={destinationOptions} hasUnassigned={hasUnassigned} />
            </Select>
            <Button
              variant="outline"
              size="default"
              onClick={onExport}
              disabled={unifiedLedger.length === 0 || !canExport}
              title={!canExport ? exportUnavailableReason : undefined}
              data-testid="button-export-excel"
            >
              <Download className="h-4 w-4 me-1.5" />
              {t("suppliers.export")}
            </Button>
          </div>

          {/* Row 2: KPI cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-3">
            <div className="rounded-lg border bg-muted/30 px-4 py-2.5">
              <p className="text-xs text-muted-foreground mb-1">{t("suppliers.totalPurchases")}</p>
              {ledgerLoading ? (
                <Skeleton className="h-5 w-24" />
              ) : (
                <p className="font-mono font-semibold text-sm">{formatAmount(totalPurchases)}</p>
              )}
            </div>
            <div className="rounded-lg border bg-muted/30 px-4 py-2.5">
              <p className="text-xs text-muted-foreground mb-1">{t("suppliers.totalPayments")}</p>
              {ledgerLoading ? (
                <Skeleton className="h-5 w-24" />
              ) : (
                <p className="font-mono font-semibold text-sm text-success-soft-foreground">
                  {formatAmount(totalPayments)}
                </p>
              )}
            </div>
            <div className="rounded-lg border bg-muted/30 px-4 py-2.5">
              <p className="text-xs text-muted-foreground mb-1">{t("suppliers.purchasesQty")}</p>
              {ledgerLoading ? (
                <Skeleton className="h-5 w-10" />
              ) : (
                <p className="font-semibold text-sm">{totalPurchasesQty}</p>
              )}
            </div>
            <div className="rounded-lg border bg-muted/30 px-4 py-2.5">
              <p className="text-xs text-muted-foreground mb-1">{t("suppliers.transactions")}</p>
              {ledgerLoading ? <Skeleton className="h-5 w-10" /> : <p className="font-semibold text-sm">{txCount}</p>}
            </div>
            <div className="rounded-lg border bg-muted/30 px-4 py-2.5">
              <p className="text-xs text-muted-foreground mb-1">
                {destinationFilter === "all" ? t("suppliers.balance") : t("suppliers.destinationNet")}
              </p>
              {ledgerLoading ? (
                <Skeleton className="h-5 w-24" />
              ) : (
                <p className="font-mono font-semibold text-sm">{formatAmount(currentBalance)}</p>
              )}
            </div>
          </div>

          {/* Row 3: date filter */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {(["all", "today", "yesterday", "this_month", "this_year"] as const).map((f) => (
              <Button
                key={f}
                variant={dateFilter === f ? "default" : "outline"}
                size="sm"
                className="text-xs"
                onClick={() => onDateFilterChange(f)}
                data-testid={`button-date-filter-${f}`}
              >
                {f === "all"
                  ? t("suppliers.all")
                  : f === "today"
                    ? t("suppliers.today")
                    : f === "yesterday"
                      ? t("suppliers.yesterday")
                      : f === "this_month"
                        ? t("suppliers.thisMonth")
                        : t("suppliers.thisYear")}
              </Button>
            ))}
            {dateFilter !== "all" && (
              <span className="ms-1 text-xs text-muted-foreground">
                {tNode("suppliers.results", { count: Number(txCount), txCount })}
              </span>
            )}
          </div>
        </DialogHeader>

        {supplier && <CentralizedSupplierHistoryPanel key={supplier.id} supplierId={supplier.id} />}
        {/* ── Tabs ── */}
        <SupplierDetailDialogTabsSection
          destinationFilter={destinationFilter}
          dialogTab={dialogTab}
          displayedRows={displayedRows}
          filteredLedgerRows={filteredLedgerRows}
          formatAmount={formatAmount}
          grandTotal={grandTotal}
          hiddenCount={hiddenCount}
          hidePayments={hidePayments}
          ledgerLoading={ledgerLoading}
          onContainerClick={onContainerClick}
          onDialogTabChange={onDialogTabChange}
          onPOClick={onPOClick}
          onToggleHidePayments={onToggleHidePayments}
          onTransactionClick={onTransactionClick}
          openingEntry={openingEntry}
          posLoading={posLoading}
          runningDestinationNet={runningDestinationNet}
          sortedPOs={sortedPOs}
          supplier={supplier}
          companyFilter={companyFilter}
          dateFilter={dateFilter}
        />
      </DialogContent>
    </Dialog>
  );
}
