import { Button } from "@/components/ui/button";
import { propertyRentalHeaderFields } from "./propertyRentalUnitFilterModel";
import type { usePropertyRentalUnitSelection } from "./usePropertyRentalUnitSelection";

export function PropertyRentalUnitFiltersBar({
  filters,
  count,
  compact,
}: {
  filters: ReturnType<typeof usePropertyRentalUnitSelection>["unitHeaderFilters"];
  count: number;
  compact: boolean;
}) {
  if (!filters || count === 0) return null;
  return (
    <>
      {compact && (
        <div className="flex flex-wrap gap-1" aria-label="Rental unit column filters">
          {propertyRentalHeaderFields.map((field) => (
            <span key={field}>{filters.render(field, "mobile")}</span>
          ))}
        </div>
      )}
      {filters.active && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            Showing {filters.filteredRows.length} of {count} units · sorted within location
          </span>
          <Button type="button" size="sm" variant="outline" onClick={filters.clear}>
            Clear column filters
          </Button>
        </div>
      )}
    </>
  );
}
