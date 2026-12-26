import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import type { HeaderSelection, HeaderValue } from "@shared/columnHeaderFilters";
import {
  daybookColumnContract,
  daybookColumnKinds,
  daybookColumnLabels,
  type DaybookColumnField,
} from "@shared/daybookColumnHeaders";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

export function DaybookColumnFilter({
  field,
  query,
  queryUrl,
  onChange,
  surface,
}: {
  field: DaybookColumnField;
  query: string;
  queryUrl: string;
  onChange: (query: string) => void;
  surface: "desktop" | "mobile";
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  const filters = daybookColumnContract.parse(query || undefined) ?? daybookColumnContract.empty;
  const save = (next: typeof filters) => {
    if (!daybookColumnContract.fits(next)) return t("daybook.tooManySelectedValues");
    onChange(daybookColumnContract.encode(next) ?? "");
  };
  return (
    <ColumnFilterMenu
      label={field === "amount" ? t("daybook.postedRowAmount") : daybookColumnLabels[field]}
      testId={`daybook-column-${surface}-${field}`}
      selection={filters.filters[field]}
      condition={{
        kind: daybookColumnKinds[field],
        strictComparisons: true,
        current: filters.conditions?.[field],
        save: (condition) => {
          const next = {
            ...filters,
            filters: { ...filters.filters },
            conditions: { ...filters.conditions, [field]: condition },
          };
          delete next.filters[field];
          return save(next);
        },
      }}
      sort={filters.sort?.field === field ? filters.sort.direction : undefined}
      onApply={(selection?: HeaderSelection) => {
        const next = { ...filters, filters: { ...filters.filters }, conditions: { ...filters.conditions } };
        delete next.conditions[field];
        if (selection) next.filters[field] = selection;
        else delete next.filters[field];
        return save(next);
      }}
      onSort={(direction) => save({ ...filters, sort: direction ? { field, direction } : undefined })}
      queryKey={["daybook-header-facet", queryUrl, field, query]}
      loadOptions={(search, offset, signal) => {
        const [path, existing = ""] = queryUrl.split("?", 2);
        const params = new URLSearchParams(existing);
        params.set("headerField", field);
        params.set("headerSearch", search);
        params.set("headerOffset", String(offset));
        return fetchContinuousJson<{ values: HeaderValue[]; nextOffset: number | null }>(`${path}?${params}`, {
          signal,
          fallbackError: t("daybook.couldNotLoadDaybook"),
        });
      }}
    />
  );
}
