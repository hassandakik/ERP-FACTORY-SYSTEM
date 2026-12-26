import type { Dispatch, ReactNode, SetStateAction } from "react";
import { Building2, ChevronDown, GitMerge } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ApiListRow } from "@shared/apiTypes";

import type { GroupingType, ProfitFilter } from "./types";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

type Setter<T> = Dispatch<SetStateAction<T>>;

interface FilterOption {
  value: string;
  label: ReactNode;
  testId: string;
}

/** An "All" row plus one toggle row per option; an empty selection means all. */
function FilterOptionList({
  allLabel,
  allTestId,
  options,
  selected,
  setSelected,
  checkboxClassName,
}: {
  allLabel: string;
  allTestId?: string;
  options: FilterOption[];
  selected: string[];
  setSelected: Setter<string[]>;
  checkboxClassName: string;
}) {
  const toggle = (value: string) =>
    setSelected((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  return (
    <div className="space-y-1">
      <div
        className="flex items-center gap-2 px-2 py-1.5 rounded-sm hover-elevate cursor-pointer"
        {...activationProps(() => setSelected([]), { role: null })}
        data-testid={allTestId}
      >
        <Checkbox checked={selected.length === 0} className={checkboxClassName} />
        <span className="text-sm font-medium">{allLabel}</span>
      </div>
      <div className="border-t my-1" />
      {options.map((option) => (
        <div
          key={option.value}
          className="flex items-center gap-2 px-2 py-1.5 rounded-sm hover-elevate cursor-pointer"
          {...activationProps(() => toggle(option.value), { role: null })}
          data-testid={option.testId}
        >
          <Checkbox checked={selected.includes(option.value)} className={checkboxClassName} />
          <span className="text-sm">{option.label}</span>
        </div>
      ))}
    </div>
  );
}

export interface SalesReportFilterControlsProps {
  periodFilter: PeriodFilterValue;
  setPeriodFilter: Setter<PeriodFilterValue>;
  isMultiCompanyMode: boolean;
  setIsMultiCompanyMode: Setter<boolean>;
  companyFilterOptions: [string, string][];
  selectedCompanies: string[];
  setSelectedCompanies: Setter<string[]>;
  grouping: GroupingType;
  setGrouping: Setter<GroupingType>;
  profitFilter: ProfitFilter;
  setProfitFilter: Setter<ProfitFilter>;
  mergeView: boolean;
  setMergeView: Setter<boolean>;
  locations: ApiListRow[];
  selectedLocations: string[];
  setSelectedLocations: Setter<string[]>;
  stockGroups: ApiListRow[];
  selectedStockGroups: string[];
  setSelectedStockGroups: Setter<string[]>;
  /** The inline bar separates company scope from the report options. */
  showSeparator?: boolean;
}

/**
 * The Sales report's scope and view controls. Rendered once in the desktop bar
 * and once in the ERP phone filter sheet, so both layouts stay in step. Returns
 * a fragment: the caller's flex row or grid owns the layout.
 */
export function SalesReportFilterControls({
  periodFilter,
  setPeriodFilter,
  isMultiCompanyMode,
  setIsMultiCompanyMode,
  companyFilterOptions,
  selectedCompanies,
  setSelectedCompanies,
  grouping,
  setGrouping,
  profitFilter,
  setProfitFilter,
  mergeView,
  setMergeView,
  locations,
  selectedLocations,
  setSelectedLocations,
  stockGroups,
  selectedStockGroups,
  setSelectedStockGroups,
  showSeparator = false,
}: SalesReportFilterControlsProps) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <>
      {/* Company toggle */}
      <Button
        variant={isMultiCompanyMode ? "default" : "outline"}
        size="sm"
        onClick={() => {
          const next = !isMultiCompanyMode;
          setIsMultiCompanyMode(next);
          setSelectedCompanies([]);
          if (next) {
            setSelectedLocations([]);
            if (periodFilter.preset === "this_month") {
              setPeriodFilter(getDefaultPeriodValue("today"));
            }
          }
        }}
        className="gap-1.5"
        data-testid="button-toggle-multi-company"
      >
        <Building2 className="w-4 h-4" />
        {isMultiCompanyMode ? t("sales-report.allCompanies") : t("sales-report.currentCompany")}
      </Button>

      {/* Company filter (multi-company only) */}
      {isMultiCompanyMode && companyFilterOptions.length > 0 && (
        <Popover>
          <CompanyFilterTrigger selectedCompanies={selectedCompanies} />
          <PopoverContent className="w-52 p-2" align="start">
            <FilterOptionList
              allLabel={t("sales-report.allCompanies")}
              allTestId="option-all-companies"
              options={companyFilterOptions.map(([code, name]) => ({
                value: code,
                label: name,
                testId: `option-company-${code}`,
              }))}
              selected={selectedCompanies}
              setSelected={setSelectedCompanies}
              checkboxClassName="h-4 w-4 pointer-events-none"
            />
          </PopoverContent>
        </Popover>
      )}

      {showSeparator && <div className="h-5 w-px bg-border" />}

      {/* Grouping */}
      <Select value={grouping} onValueChange={(value) => setGrouping(value as GroupingType)}>
        <SelectTrigger className="w-28 h-9" data-testid="select-grouping">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="daily">{t("sales-report.daily")}</SelectItem>
          <SelectItem value="monthly">{t("sales-report.monthly")}</SelectItem>
          <SelectItem value="yearly">{t("sales-report.yearly")}</SelectItem>
        </SelectContent>
      </Select>

      {/* Profit filter */}
      <Select value={profitFilter} onValueChange={(value) => setProfitFilter(value as ProfitFilter)}>
        <SelectTrigger className="w-36 h-9" data-testid="select-profit-filter">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("sales-report.allProfits")}</SelectItem>
          <SelectItem value="positive">{t("sales-report.positiveOnly")}</SelectItem>
          <SelectItem value="negative">{t("sales-report.negativeOnly")}</SelectItem>
        </SelectContent>
      </Select>

      {/* Merge view toggle */}
      <Button
        variant={mergeView ? "default" : "outline"}
        size="sm"
        onClick={() => setMergeView((v) => !v)}
        className="gap-1.5"
        data-testid="button-merge-view"
      >
        <GitMerge className="w-4 h-4" />
        {t("sales-report.merged")}
      </Button>

      {/* Locations multi-select */}
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            data-testid="button-location-filter"
            disabled={isMultiCompanyMode}
          >
            {selectedLocations.length === 0
              ? t("sales-report.allLocations")
              : t("sales-report.locations", { count: selectedLocations.length, count2: selectedLocations.length })}
            <ChevronDown className="w-3 h-3" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-52 p-2" align="start">
          <FilterOptionList
            allLabel={t("sales-report.allLocations")}
            options={locations.map((loc) => ({
              value: String(loc.id),
              label: loc.name,
              testId: `option-location-${loc.id}`,
            }))}
            selected={selectedLocations}
            setSelected={setSelectedLocations}
            checkboxClassName="h-4 w-4"
          />
        </PopoverContent>
      </Popover>

      {/* Groups multi-select */}
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1.5" data-testid="button-group-filter">
            {selectedStockGroups.length === 0
              ? t("sales-report.allGroups")
              : t("sales-report.groups", { count: selectedStockGroups.length, count2: selectedStockGroups.length })}
            <ChevronDown className="w-3 h-3" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-52 p-2" align="start">
          <FilterOptionList
            allLabel={t("sales-report.allGroups")}
            options={stockGroups.map((g) => ({
              value: String(g.id),
              label: g.name,
              testId: `option-group-${g.id}`,
            }))}
            selected={selectedStockGroups}
            setSelected={setSelectedStockGroups}
            checkboxClassName="h-4 w-4"
          />
        </PopoverContent>
      </Popover>
    </>
  );
}

function CompanyFilterTrigger({ selectedCompanies }: { selectedCompanies: string[] }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <PopoverTrigger asChild>
      <Button variant="outline" size="sm" className="gap-1.5" data-testid="button-company-filter">
        <Building2 className="w-4 h-4" />
        {selectedCompanies.length === 0
          ? t("sales-report.allCompanies")
          : t("sales-report.co", { count: String(selectedCompanies.length) })}
        <ChevronDown className="w-3 h-3" />
      </Button>
    </PopoverTrigger>
  );
}
