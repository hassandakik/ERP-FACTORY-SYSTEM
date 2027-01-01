/**
 * The one Daybook filter bar (ERP, Properties, Factory and POS Daybooks).
 *
 * Period with day stepper, search, the page's own type/status dropdowns and the
 * active-filter chip row. Pure presentation: every value and handler belongs to
 * the page, so what is filtered and how stays with each company type.
 */
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CoreErpFilterGrid } from "@/components/ui/core-erp-mobile";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { NavigablePeriodFilter } from "@/components/ui/navigable-period-filter";
import { SearchField } from "@/components/ui/search-field";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

export interface DaybookFilterChip {
  id: string;
  label: ReactNode;
  onRemove: () => void;
  testId?: string;
}

export interface DaybookFilterBarProps {
  period: PeriodFilterValue;
  onPeriodChange: (value: PeriodFilterValue) => void;
  periodTestId?: string;
  scopeKey: string;
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  searchLabel?: string;
  searchTestId?: string;
  /** Number of active dropdown filters (shown on the phone Filters trigger). */
  activeCount: number;
  /** Removable chips for the active filters, shown under the bar. */
  chips?: readonly DaybookFilterChip[];
  hasActiveFilters: boolean;
  onClearFilters?: () => void;
  /** The page's own dropdowns (type, status, cost center...). */
  children?: ReactNode;
  "data-testid"?: string;
}

/** The filters sit at the top of a `DaybookLedger`. Touch screens keep 44px targets at every width. */
const PANEL_CLASS =
  "border-b p-3 pointer-coarse:[&_:is(input,[role=combobox],[data-testid=period-filter]_button)]:min-h-11";

export function DaybookFilterBar({
  period,
  onPeriodChange,
  periodTestId = "period-filter",
  scopeKey,
  search,
  onSearchChange,
  searchPlaceholder,
  searchLabel,
  searchTestId = "input-search",
  activeCount,
  chips = [],
  hasActiveFilters,
  onClearFilters,
  children,
  "data-testid": testId = "daybook-filters",
}: DaybookFilterBarProps) {
  const { t } = useModuleTranslation(daybookCatalog);
  const periodControl = (
    <NavigablePeriodFilter scopeKey={scopeKey} value={period} onChange={onPeriodChange} data-testid={periodTestId} />
  );

  const searchControl = (
    <SearchField
      value={search}
      onValueChange={onSearchChange}
      placeholder={searchPlaceholder}
      aria-label={searchLabel}
      wrapperClassName="lg:col-span-2 xl:col-span-1"
      data-testid={searchTestId}
    />
  );

  return (
    <div className={PANEL_CLASS}>
      <div className="flex min-w-0 flex-col gap-2">
        <ErpMobileFilters
          label={t("daybook.daybookFilters")}
          primary={periodControl}
          quick={searchControl}
          activeCount={activeCount}
          onClear={onClearFilters}
          canClear={hasActiveFilters}
          data-testid={testId}
        >
          {(layout) => (
            <CoreErpFilterGrid
              className={cn("border-0 bg-transparent p-0", layout === "sheet" ? "gap-3" : "gap-2")}
              label={t("daybook.daybookFilters")}
            >
              {layout === "inline" && periodControl}
              {children}
              {layout === "inline" && searchControl}
            </CoreErpFilterGrid>
          )}
        </ErpMobileFilters>

        {hasActiveFilters && (
          <div
            className="flex max-w-full items-center gap-1.5 overflow-x-auto overscroll-x-contain pb-1"
            aria-label={t("daybook.activeDaybookFilters")}
          >
            <span className="shrink-0 text-xs text-muted-foreground">{t("daybook.active")}</span>
            {chips.map((chip) => (
              <Button
                key={chip.id}
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 shrink-0 gap-1 px-2 text-xs"
                aria-label={t("daybook.remove", {
                  value: String(
                    typeof chip.label === "string" ? chip.label : t("daybook.filter", { id: String(chip.id) })
                  ),
                })}
                onClick={chip.onRemove}
                data-testid={chip.testId}
              >
                {chip.label}
                <X className="h-3 w-3" aria-hidden="true" />
              </Button>
            ))}
            {onClearFilters && <ResetFiltersButton onClearFilters={onClearFilters} />}
          </div>
        )}
      </div>
    </div>
  );
}

function ResetFiltersButton({ onClearFilters }: { onClearFilters: DaybookFilterBarProps["onClearFilters"] }) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-6 shrink-0 gap-1 px-2 text-xs"
      onClick={onClearFilters}
      data-testid="button-reset-filters"
    >
      <X className="h-3 w-3" />
      {t("daybook.resetFilters")}
    </Button>
  );
}
