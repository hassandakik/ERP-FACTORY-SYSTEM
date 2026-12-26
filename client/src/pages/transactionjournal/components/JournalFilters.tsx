/**
 * Filter card for the All Daybook page: period, company multi-select, voucher
 * type, currency, status, the factory include toggle and search.
 *
 * Split out of TransactionJournal.tsx unchanged — every control still resets
 * pagination to page 1 exactly where it did before.
 */
import { Filter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NavigablePeriodFilter } from "@/components/ui/navigable-period-filter";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import type { TransactionJournalModel } from "../useTransactionJournalModel";
import { JournalPhoneSearch } from "./JournalPhoneSearch";
import {
  CompanyFilter,
  VoucherTypeFilter,
  CurrencyFilter,
  StatusFilter,
  FactoryToggle,
  JournalSearch,
} from "./JournalFilterFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";

export function JournalFilters({ model }: { model: TransactionJournalModel }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  const activeFilterCount = [
    model.selectedCos.length > 0,
    model.voucherType !== "all",
    model.currency !== "all",
    model.optionalFilter !== "all",
    model.includeFactory,
  ].filter(Boolean).length;

  const periodControl = (
    <div className="w-full space-y-1.5 sm:w-auto">
      <Label className="text-[11px] font-semibold text-muted-foreground">{t("transaction-journal.period")}</Label>
      <NavigablePeriodFilter
        scopeKey={JSON.stringify([
          "transaction-journal",
          model.activeCompanyId,
          model.selectedCos,
          model.includeFactory,
        ])}
        value={model.periodFilter}
        onChange={model.applyPeriodFilter}
        data-testid="period-filter"
      />
    </div>
  );

  const advancedControls = (
    <>
      {/* Company multi-select */}
      <CompanyFilter model={model} />

      {/* Voucher type */}
      <VoucherTypeFilter model={model} />

      {/* Currency */}
      <CurrencyFilter model={model} />

      {/* Status */}
      <StatusFilter model={model} />

      {/* Factory toggle */}
      <FactoryToggle model={model} />
    </>
  );

  const searchControl = <JournalSearch model={model} />;

  return (
    <ErpMobileFilters
      label={t("transaction-journal.allDaybookFilters")}
      primary={
        <NavigablePeriodFilter
          scopeKey={JSON.stringify([
            "transaction-journal",
            model.activeCompanyId,
            model.selectedCos,
            model.includeFactory,
          ])}
          value={model.periodFilter}
          onChange={model.applyPeriodFilter}
          data-testid="period-filter"
        />
      }
      quick={<JournalPhoneSearch model={model} />}
      activeCount={activeFilterCount}
      onClear={model.resetFilters}
      canClear={model.hasActiveFilters}
      data-testid="journal-filters"
    >
      {(layout) =>
        layout === "sheet" ? (
          <div className="grid gap-3">{advancedControls}</div>
        ) : (
          <Card className="overflow-hidden rounded-2xl border-slate-200/80 bg-white/80 shadow-sm dark:border-violet-400/20 dark:bg-slate-900/60">
            <CardHeader className="px-4 pb-1.5 pt-3 sm:px-5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300">
                    <Filter className="h-3.5 w-3.5" />
                  </span>
                  <CardTitle className="text-sm font-semibold tracking-tight">
                    {t("transaction-journal.filters")}
                  </CardTitle>
                </div>
                {model.hasActiveFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1.5 rounded-lg text-xs text-muted-foreground hover:text-violet-700 dark:hover:text-violet-300"
                    onClick={model.resetFilters}
                    data-testid="button-reset-filters"
                  >
                    <X className="h-4 w-4" />
                    {t("transaction-journal.resetFilters")}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="px-4 pb-4 pt-1 sm:px-5">
              <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
                {periodControl}
                {advancedControls}
                {searchControl}
              </div>
            </CardContent>
          </Card>
        )
      }
    </ErpMobileFilters>
  );
}
