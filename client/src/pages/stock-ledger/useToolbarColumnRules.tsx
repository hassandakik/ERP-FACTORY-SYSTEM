import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { ColumnFilterToolbar, FilteredNote } from "./columnFilterParts";

/**
 * Loaded-row header rules rendered as one toolbar above a table or card list.
 * The toolbar is the only control set on every screen size, so phone and
 * desktop apply the same rules. `scope` must change with company and any other
 * dataset boundary; a change starts with no rules.
 */
export function useToolbarColumnRules<Row, Field extends string>(
  rows: readonly Row[],
  columns: ReturnType<typeof defineLoadedTableColumns<Row, Field>>,
  scope: string,
  prefix: string,
  label: string,
  /** Runs after every rule change, e.g. to return a paged list to its first page. */
  onChange?: () => void
) {
  const rules = useLoadedTableColumnMenus(rows, columns, scope, prefix, onChange);
  const controls =
    rows.length > 0 ? (
      <>
        <ColumnFilterToolbar testId={`${prefix}-filters`} label={label}>
          {columns.fields.map((field) => (
            <span key={field}>{rules.render(field, "desktop")}</span>
          ))}
        </ColumnFilterToolbar>
        {rules.active && (
          <FilteredNote
            shown={rules.filteredRows.length}
            total={rows.length}
            clear={rules.clear}
            testId={`${prefix}-filtered`}
          />
        )}
      </>
    ) : null;
  return { ...rules, controls, noMatches: rules.active && rows.length > 0 && rules.filteredRows.length === 0 };
}
