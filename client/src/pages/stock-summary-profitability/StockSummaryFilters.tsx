import { Button } from "@/components/ui/button";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { SearchField } from "@/components/ui/search-field";
import { stockSummaryProfitabilityCatalog } from "@/i18n/catalog/stock-summary-profitability";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { MultiSelectFilter } from "@/pages/stock-in-sales-report/StockInSalesReportFilters";
import type { StockSummaryModel } from "./useStockSummaryReport";

function ChoiceFilters({ m }: { m: StockSummaryModel }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  return (
    <>
      {m.companies.length > 1 && (
        <MultiSelectFilter
          label={t("stock-summary-profitability.companies")}
          kind="company"
          items={m.companies}
          selectedIds={m.choices.companyIds}
          onChange={m.chooseCompanies}
          testId="button-stock-summary-companies"
        />
      )}
      {m.locations.length > 0 && (
        <MultiSelectFilter
          label={t("stock-summary-profitability.locations")}
          kind="location"
          items={m.locations}
          selectedIds={m.choices.locationIds}
          onChange={(locationIds) => m.setChoices({ ...m.choices, locationIds })}
          testId="button-stock-summary-locations"
        />
      )}
      <MultiSelectFilter
        label={t("stock-summary-profitability.stockGroups")}
        kind="group"
        items={m.groups}
        selectedIds={m.choices.groups}
        onChange={(groups) => m.setChoices({ ...m.choices, groups })}
        testId="button-stock-summary-groups"
      />
    </>
  );
}

export function StockSummaryFilters({ m }: { m: StockSummaryModel }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const active = m.activeFilters;
  const period = (
    <ReportPeriodFilter value={m.period} onChange={m.setPeriod} data-testid="period-filter-stock-summary" />
  );
  const search = (
    <SearchField
      value={m.search}
      onValueChange={m.setSearch}
      placeholder={t("stock-summary-profitability.search")}
      wrapperClassName="min-w-0 flex-1 sm:max-w-xs"
      data-testid="input-stock-summary-search"
    />
  );
  return (
    <ErpMobileFilters
      label={t("stock-summary-profitability.filters")}
      primary={period}
      quick={search}
      activeCount={active}
      onClear={m.clear}
      canClear={active > 0 || m.search !== ""}
      data-testid="stock-summary-filters"
    >
      {(layout) =>
        layout === "sheet" ? (
          <div className="grid gap-3">
            <ChoiceFilters m={m} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {period}
            <ChoiceFilters m={m} />
            {search}
            <Button variant="ghost" size="sm" onClick={m.clear} disabled={active === 0 && m.search === ""}>
              {t("stock-summary-profitability.clear")}
            </Button>
          </div>
        )
      }
    </ErpMobileFilters>
  );
}
