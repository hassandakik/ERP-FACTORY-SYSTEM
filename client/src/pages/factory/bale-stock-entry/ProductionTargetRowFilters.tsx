import { SearchField } from "@/components/ui/search-field";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function ProductionTargetRowFilters({ state }: { state: ReturnType<typeof useFactoryProductionTargetsState> }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { search, setSearch, tr, categoryFilter, setCategoryFilter, categoryOptions, statusFilter, setStatusFilter } =
    state;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="relative w-full min-w-0 flex-1 basis-60 sm:max-w-md">
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={tr("searchPlaceholder")}
          aria-label={tr("searchPlaceholder")}
          showClear={false}
          clearOnEscape={false}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger
            className="w-full max-sm:min-h-11 sm:w-44"
            aria-label={t("factory-production.filterCategory")}
            data-testid="select-production-category-filter"
          >
            <SelectValue placeholder={t("factory-production.allCategories")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-production.allCategories")}</SelectItem>
            {categoryOptions.map((category) => (
              <SelectItem key={category} value={category}>
                {category}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger
            className="w-full max-sm:min-h-11 sm:w-40"
            aria-label={t("factory-production.filterAttendance")}
            data-testid="select-production-attendance-filter"
          >
            <SelectValue placeholder={t("factory-production.allStatuses")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-production.allStatuses")}</SelectItem>
            <SelectItem value="present">{tr("present")}</SelectItem>
            <SelectItem value="absent">{tr("absent")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
