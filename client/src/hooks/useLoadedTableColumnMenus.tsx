import { useId, useMemo, useState } from "react";
import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import { createColumnHeaderContract, type HeaderSelection } from "@shared/columnHeaderFilters";
import {
  applyLoadedColumnHeaders,
  loadedColumnFacet,
  searchLoadedColumnFacet,
  type ColumnValues,
} from "@shared/loadedColumnHeaders";
import { panelsText } from "@/i18n/catalog/panels";

export function defineLoadedTableColumns<Row, const Field extends string>(
  fields: readonly Field[],
  labels: Readonly<Record<Field, string>>,
  kinds: Readonly<Record<Field, HeaderKind>>,
  values: ColumnValues<Row, Field>,
  strictComparisons = false
) {
  return {
    fields,
    labels,
    kinds,
    values,
    strictComparisons,
    contract: createColumnHeaderContract(fields, kinds, strictComparisons),
  };
}

/** A parent may own the encoded rules when multiple responsive renderers share one dataset. */
export type ControlledLoadedColumnRules = {
  encoded: string | null;
  onChange: (encoded: string | null) => void;
};

/** The rules with this field's value selection replaced; its condition goes, as only one of them applies. */
function withSelection<Query extends { filters: object; conditions?: object }>(
  query: Query,
  field: string,
  selection: HeaderSelection | undefined
): Query {
  const filters: Record<string, unknown> = { ...query.filters };
  const conditions: Record<string, unknown> = { ...query.conditions };
  delete conditions[field];
  if (selection) filters[field] = selection;
  else delete filters[field];
  return { ...query, filters, conditions };
}

/** Only accept a complete, already authorized list. The scope changes with the active dataset/company. */
export function useLoadedTableColumnMenus<Row, Field extends string>(
  rows: readonly Row[],
  columns: ReturnType<typeof defineLoadedTableColumns<Row, Field>>,
  scope: string,
  testIdPrefix: string,
  onChange?: () => void,
  controlled?: ControlledLoadedColumnRules
) {
  const { fields, labels, kinds, values, contract, strictComparisons } = columns;
  // Field eligibility can change even when the caller's dataset scope does not.
  // Never keep hidden-field rules or facets after a permission/column change.
  const ruleScope = JSON.stringify([scope, fields.map((field) => [field, kinds[field]]), strictComparisons]);
  const [saved, setSaved] = useState({ scope: ruleScope, query: contract.empty });
  const instance = useId();
  // Reset on scope change, even if the user switches back without applying another rule.
  if (saved.scope !== ruleScope) setSaved({ scope: ruleScope, query: contract.empty });
  const sent = controlled?.encoded ?? null;
  const sentQuery = (sent === null ? null : contract.parse(sent)) ?? contract.empty;
  const query = controlled ? sentQuery : saved.scope === ruleScope ? saved.query : contract.empty;
  const filteredRows = useMemo(
    () => applyLoadedColumnHeaders(rows, query, values, kinds),
    [rows, query, values, kinds]
  );
  const facets = useMemo(
    () =>
      Object.fromEntries(
        fields.map((field) => [field, loadedColumnFacet(rows, query, values, field, kinds)])
      ) as Record<Field, (string | null)[]>,
    [fields, rows, query, values, kinds]
  );

  function save(next: typeof query) {
    if (!contract.fits(next)) return panelsText("panels.tooManySelectedValues");
    if (controlled) controlled.onChange(contract.encode(next));
    else setSaved({ scope: ruleScope, query: next });
    onChange?.();
  }

  function render(field: Field, surface: "desktop" | "mobile", iconOnly = false) {
    return (
      <ColumnFilterMenu
        key={JSON.stringify([ruleScope, field, surface])}
        label={labels[field]}
        iconOnly={iconOnly}
        testId={`${testIdPrefix}-${surface}-${field}`}
        selection={query.filters[field]}
        condition={{
          kind: kinds[field],
          strictComparisons,
          current: query.conditions?.[field],
          save: (condition) => {
            const next = {
              ...query,
              filters: { ...query.filters },
              conditions: { ...query.conditions, [field]: condition },
            };
            delete next.filters[field];
            return save(next);
          },
        }}
        sort={query.sort?.field === field ? query.sort.direction : undefined}
        onApply={(selection) => save(withSelection(query, field, selection))}
        onSort={(direction) => save({ ...query, sort: direction ? { field, direction } : undefined })}
        queryKey={[testIdPrefix, instance, ruleScope, field, facets[field]]}
        loadOptions={async (search, offset) => searchLoadedColumnFacet(facets[field], search, offset)}
      />
    );
  }

  return {
    fields,
    active: contract.encode(query) !== null,
    sorted: Boolean(query.sort),
    sort: query.sort,
    filteredRows,
    render,
    clear: () => save(contract.empty),
  };
}
