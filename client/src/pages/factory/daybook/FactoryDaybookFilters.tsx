import { labelSet } from "@/i18n/labelSet";
/**
 * Filter bar for the Factory Daybook transactions tab, on the shared Daybook
 * filter bar. Pure presentation over the page model: only transaction types
 * available for the selected period appear in the type dropdown.
 */
import { DaybookFilterBar, type DaybookFilterChip } from "@/components/daybook/DaybookFilterBar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FactoryDaybookModel } from "./useFactoryDaybookModel";
import { formatTxType } from "./daybookUtils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";

const STATUS_LABELS = labelSet(
  { all: "factory-books.allEntries", exclude: "factory-books.excludeOptional", only: "factory-books.onlyOptional" },
  factoryBooksText
);

export function FactoryDaybookFilters({ model }: { model: FactoryDaybookModel }) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  const chips: DaybookFilterChip[] = [
    ...(model.txTypeFilter !== "ALL"
      ? [
          {
            id: "type",
            label: formatTxType(model.txTypeFilter),
            onRemove: () => model.setTxTypeFilter("ALL"),
            testId: "chip-type",
          },
        ]
      : []),
    ...(model.statusFilter !== "all"
      ? [
          {
            id: "status",
            label: STATUS_LABELS[model.statusFilter],
            onRemove: () => model.setStatusFilter("all"),
            testId: "chip-status",
          },
        ]
      : []),
    ...(model.searchQuery
      ? [
          {
            id: "search",
            label: <>{tNode("factory-books.search", { searchQuery: model.searchQuery })}</>,
            onRemove: () => model.setSearchQuery(""),
            testId: "chip-search",
          },
        ]
      : []),
  ];

  return (
    <DaybookFilterBar
      period={model.periodFilter}
      onPeriodChange={model.setPeriodFilter}
      scopeKey={`factory-daybook:${model.companyId}`}
      search={model.searchQuery}
      onSearchChange={model.setSearchQuery}
      searchPlaceholder={t("factory-books.search2")}
      searchLabel={factoryBooksText("factory-books.searchFactoryTransactions")}
      activeCount={(model.txTypeFilter !== "ALL" ? 1 : 0) + (model.statusFilter !== "all" ? 1 : 0)}
      chips={chips}
      hasActiveFilters={model.hasActiveFilters}
      onClearFilters={model.clearFilters}
      data-testid="factory-daybook-filters"
    >
      <Select value={model.txTypeFilter} onValueChange={model.setTxTypeFilter} onOpenChange={model.setTypeMenuOpen}>
        <SelectTrigger
          className="daybook-filter-control w-full"
          aria-label={t("factory-books.transactionType")}
          data-testid="select-tx-type"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">{t("factory-books.allTypes")}</SelectItem>
          {model.availableTxTypes.map((type) => (
            <SelectItem key={type} value={type}>
              {formatTxType(type)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <StatusSelect model={model} />
      {model.columnHeaders && (
        <div className="flex flex-wrap gap-1 sm:hidden" data-testid="factory-daybook-mobile-column-filters">
          {model.columnHeaders.render("date", "mobile")}
          {model.columnHeaders.render("type", "mobile")}
        </div>
      )}
    </DaybookFilterBar>
  );
}

function StatusSelect({ model }: { model: FactoryDaybookModel }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <Select value={model.statusFilter} onValueChange={(v) => model.setStatusFilter(v as "all" | "exclude" | "only")}>
      <SelectTrigger
        className="daybook-filter-control w-full"
        aria-label={t("factory-books.status")}
        data-testid="select-status-filter"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(STATUS_LABELS) as (keyof typeof STATUS_LABELS)[]).map((value) => (
          <SelectItem key={value} value={value}>
            {STATUS_LABELS[value]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
