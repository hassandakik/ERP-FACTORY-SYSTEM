import { usePartnerTexts, type usePartnerName } from "@/hooks/usePartnerName";
import { ChevronDown, Columns, Filter, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchField } from "@/components/ui/search-field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ALL_COLUMNS, STATUS_OPTIONS } from "./utils";
import type { useSupplierProfitCheckModel } from "./useSupplierProfitCheckModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog, supplierprofitcheckText } from "@/i18n/catalog/supplierprofitcheck";

type ProfitModel = ReturnType<typeof useSupplierProfitCheckModel>;

/** Search by item code or name. */
function ProfitCheckItemSearch({ model }: { model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <SearchField
      placeholder={t("supplierprofitcheck.searchCodeName")}
      value={model.search}
      onValueChange={model.setSearch}
      wrapperClassName="min-w-48 flex-1 max-sm:w-full"
      className="rounded-lg"
      data-testid="input-search"
    />
  );
}

/** Says that several statuses can be combined. */
function StatusFilterHint() {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <div className="mt-2 pt-1.5 border-t">
      <p className="text-[11px] text-muted-foreground px-1.5">{t("supplierprofitcheck.selectMultipleToCombine")}</p>
    </div>
  );
}

/** The two partner columns are named after the company's partner. */
function columnLabel(column: (typeof ALL_COLUMNS)[number], partner: ReturnType<typeof usePartnerName>) {
  if (column.key !== "hassanPrice" && column.key !== "hassanProfit") return column.label;
  return supplierprofitcheckText(`supplierprofitcheck.${column.key}`, partner);
}

export function SupplierProfitCheckFilters({ model }: { model: ProfitModel }) {
  const { t, tNode, partner } = usePartnerTexts(supplierprofitcheckCatalog);
  if (!model.loaded) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 p-4">
      <ProfitCheckItemSearch model={model} />

      <Popover open={model.showStatusPicker} onOpenChange={model.setShowStatusPicker}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className={`gap-1.5 ${model.activeStatuses.length > 0 ? "border-warning-soft-border bg-warning-soft text-warning-soft-foreground" : ""}`}
            data-testid="button-status-filter"
          >
            <Filter className="w-3.5 h-3.5" />
            {model.statusFilterLabel}
            {model.activeStatuses.length > 0 && (
              <Badge variant="warning" className="ms-1 px-1.5 py-0 h-4 text-[11px]">
                {model.activeStatuses.length}
              </Badge>
            )}
            <ChevronDown className="w-3.5 h-3.5 ms-auto opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-52 p-2" align="start" aria-label={t("supplierprofitcheck.filterByStatus")}>
          <div className="flex items-center justify-between mb-2 pb-1.5 border-b">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("supplierprofitcheck.filterByStatus")}
            </span>
            {model.activeStatuses.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-5 text-xs px-1.5"
                onClick={() => model.setActiveStatuses([])}
                data-testid="button-clear-status"
              >
                {t("supplierprofitcheck.clear")}
              </Button>
            )}
          </div>
          <div className="space-y-0.5">
            {STATUS_OPTIONS.map((option) => (
              <label
                key={option.value}
                className="flex items-center gap-2.5 px-1.5 py-1.5 rounded-md hover-elevate cursor-pointer"
                data-testid={`status-filter-${option.value}`}
              >
                <Checkbox
                  checked={model.activeStatuses.includes(option.value)}
                  onCheckedChange={() => model.toggleStatus(option.value)}
                />
                <span className={`w-2 h-2 rounded-full shrink-0 ${option.dot}`} />
                <span className="text-sm">{option.label}</span>
              </label>
            ))}
          </div>
          <StatusFilterHint />
        </PopoverContent>
      </Popover>

      <Popover open={model.showColPicker} onOpenChange={model.setShowColPicker}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="gap-1.5" data-testid="button-columns">
            <Columns className="w-3.5 h-3.5" /> {t("supplierprofitcheck.columns")}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-56 p-2" align="start" aria-label={t("supplierprofitcheck.columns")}>
          <div className="flex items-center justify-between mb-2 pb-1.5 border-b">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("supplierprofitcheck.columns")}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-5 text-xs px-1.5"
              onClick={model.resetCols}
              data-testid="button-reset-columns"
            >
              <RotateCcw className="w-3 h-3 me-1" /> {t("supplierprofitcheck.reset")}
            </Button>
          </div>
          <div className="space-y-0.5">
            {ALL_COLUMNS.map((column) => (
              <label
                key={column.key}
                className="flex items-center gap-2.5 px-1.5 py-1.5 rounded-md hover-elevate cursor-pointer"
                data-testid={`col-toggle-${column.key}`}
              >
                <Checkbox
                  checked={model.colVisibility[column.key]}
                  onCheckedChange={() => model.toggleCol(column.key)}
                />
                <span className="text-sm">{columnLabel(column, partner)}</span>
              </label>
            ))}
          </div>
        </PopoverContent>
      </Popover>

      {(model.search || model.activeStatuses.length > 0) && (
        <span className="text-xs text-muted-foreground">
          {tNode("supplierprofitcheck.showingOf", {
            count: model.filteredRows.length,
            count2: model.computedRows.length,
          })}
        </span>
      )}
    </div>
  );
}
