/**
 * Server-side header rules for All Daybook. The journal is read one server page
 * at a time, so every rule and facet list is evaluated by
 * the All Daybook list endpoint over the whole authorized, toolbar-scoped result
 * before the page and count. Amounts are not offered; the per-company summary
 * cards keep the toolbar scope.
 */
import { Button } from "@/components/ui/button";
import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
import type { HeaderSelection, HeaderValue } from "@shared/columnHeaderFilters";
import {
  globalJournalColumnContract as contract,
  globalJournalColumnFields,
  globalJournalColumnKinds,
  globalJournalColumnLabels,
  type GlobalJournalColumnField,
} from "@shared/globalJournalColumnHeaders";
import type { TransactionJournalModel } from "../useTransactionJournalModel";

type ColumnFilters = TransactionJournalModel["columnFilters"];

function JournalColumnFilter({
  field,
  columnFilters,
}: {
  field: GlobalJournalColumnField;
  columnFilters: ColumnFilters;
}) {
  const { query, setQuery, queryUrl } = columnFilters;
  const filters = contract.parse(query || undefined) ?? contract.empty;
  const save = (next: typeof filters) => {
    if (!contract.fits(next)) return "Too many selected values.";
    setQuery(contract.encode(next) ?? "");
  };
  return (
    <ColumnFilterMenu
      label={globalJournalColumnLabels[field]}
      testId={`journal-column-desktop-${field}`}
      selection={filters.filters[field]}
      condition={{
        kind: globalJournalColumnKinds[field],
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
      onApply={(selection?: HeaderSelection) => {
        const next = { ...filters, filters: { ...filters.filters }, conditions: { ...filters.conditions } };
        delete next.conditions[field];
        if (selection) next.filters[field] = selection;
        else delete next.filters[field];
        return save(next);
      }}
      sort={filters.sort?.field === field ? filters.sort.direction : undefined}
      onSort={(direction) => save({ ...filters, sort: direction ? { field, direction } : undefined })}
      queryKey={["journal-header-facet", queryUrl, field, query]}
      loadOptions={(search, offset, signal) => {
        const [path, existing = ""] = queryUrl.split("?", 2);
        const params = new URLSearchParams(existing);
        params.set("headerField", field);
        params.set("headerSearch", search);
        params.set("headerOffset", String(offset));
        return fetchContinuousJson<{ values: HeaderValue[]; nextOffset: number | null }>(`${path}?${params}`, {
          signal,
          fallbackError: "Could not load All Daybook column values",
        });
      }}
    />
  );
}

export function JournalColumnFilters({ model }: { model: TransactionJournalModel }) {
  const { columnFilters } = model;
  return (
    <div className="px-3 pt-1 sm:px-4">
      <ColumnFilterToolbar testId="journal-column-filters" label="All Daybook column filters">
        {globalJournalColumnFields.map((field) => (
          <JournalColumnFilter key={field} field={field} columnFilters={columnFilters} />
        ))}
        {columnFilters.query && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            onClick={() => columnFilters.setQuery("")}
            data-testid="journal-column-filters-clear"
          >
            Clear column filters
          </Button>
        )}
      </ColumnFilterToolbar>
    </div>
  );
}
