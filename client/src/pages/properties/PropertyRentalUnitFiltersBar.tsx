import { Button } from "@/components/ui/button";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { propertyRentalHeaderFields } from "./propertyRentalUnitFilterModel";
import type { usePropertyRentalUnitSelection } from "./usePropertyRentalUnitSelection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export function PropertyRentalUnitFiltersBar({
  filters,
  count,
  compact,
}: {
  filters: ReturnType<typeof usePropertyRentalUnitSelection>["unitHeaderFilters"];
  count: number;
  compact: boolean;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  if (!filters || count === 0) return null;
  return (
    <>
      {compact && (
        <PhoneFilterRow aria-label={t("property-rental.rentalUnitColumnFilters")}>
          {propertyRentalHeaderFields.map((field) => (
            <span key={field}>{filters.render(field, "mobile")}</span>
          ))}
        </PhoneFilterRow>
      )}
      {filters.active && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {tNode("property-rental.showingOfUnitsSorted", { count: filters.filteredRows.length, count2: count })}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={filters.clear}>
            {t("property-rental.clearColumnFilters")}
          </Button>
        </div>
      )}
    </>
  );
}
