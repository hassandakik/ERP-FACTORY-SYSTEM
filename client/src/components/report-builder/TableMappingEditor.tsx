import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TemplateDefinition, TemplateTable } from "@shared/reportBuilder/templateDefinition";
import { checkedTable, mappedColumns, parseFilterValue, type MappingCatalog } from "./mappingModel";
interface Props {
  table: TemplateTable;
  definition: TemplateDefinition;
  catalog: MappingCatalog;
  disabled: boolean;
  onApply: (table: TemplateTable) => boolean;
}
export function TableMappingEditor({ table, definition, catalog, disabled, onApply }: Props) {
  const [draft, setDraft] = useState(() => structuredClone(table));
  const [field, setField] = useState(""),
    [filterField, setFilterField] = useState(""),
    [filterValue, setFilterValue] = useState(""),
    [nullFilter, setNullFilter] = useState(false);
  const [totalField, setTotalField] = useState(""),
    [operation, setOperation] = useState<"count" | "sum">("sum");
  const [unitKind, setUnitKind] = useState<"quantity" | "currency">("currency"),
    [unit, setUnit] = useState(""),
    [currencyField, setCurrencyField] = useState("");
  const [error, setError] = useState("");
  const columns = mappedColumns(draft, definition, catalog);
  const update = (patch: Partial<TemplateTable>) => setDraft({ ...draft, ...patch });
  function move(index: number, delta: number) {
    const next = [...draft.columns],
      target = index + delta;
    if (target < 0 || target >= next.length) return;
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    update({ columns: next });
  }
  function addFilter() {
    try {
      const column = columns.find((c) => c.key === filterField);
      if (!column) throw Error("Select filter field");
      const equals = parseFilterValue(column, filterValue, nullFilter);
      update({ filters: [...draft.filters.filter((f) => f.field !== filterField), { field: filterField, equals }] });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid filter");
    }
  }
  function addTotal() {
    const target = draft.columns.find((c, i) => i > 0 && c.field === totalField);
    if (!target) {
      setError("Choose a numeric column other than the first.");
      return;
    }
    const total: TemplateTable["totals"][number] =
      operation === "count"
        ? { operation, targetField: target.field }
        : {
            operation,
            targetField: target.field,
            unit:
              unitKind === "quantity"
                ? { kind: unitKind, label: unit }
                : { kind: unitKind, code: unit.toUpperCase(), currencyField },
          };
    update({ totals: [...draft.totals.filter((t) => t.targetField !== target.field), total] });
    setError("");
  }
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded border p-3">
      <legend className="px-1 font-medium">Table field mapping</legend>
      <p className="text-xs text-muted-foreground">
        Source: {draft.bindingKey}. Derived fields are available when their typed component configuration is present. No
        live values are loaded.
      </p>
      {!columns.length && <p role="alert">Source descriptor unavailable. Mapping cannot be applied.</p>}
      <div className="flex gap-2">
        <select
          aria-label="Available field"
          className="min-w-0 flex-1 rounded border bg-background p-2"
          value={field}
          onChange={(e) => setField(e.target.value)}
        >
          <option value="">Select field</option>
          {columns
            .filter((c) => !draft.columns.some((v) => v.field === c.key))
            .map((c) => (
              <option key={c.key} value={c.key}>
                {c.key} · {c.type}
              </option>
            ))}
        </select>
        <Button
          type="button"
          disabled={!field || !columns.some((c) => c.key === field) || draft.columns.some((c) => c.field === field)}
          onClick={() => {
            update({ columns: [...draft.columns, { field, header: field }] });
            setField("");
          }}
        >
          Add column
        </Button>
      </div>
      {draft.columns.map((c, i) => (
        <div className="flex flex-wrap items-center gap-1" key={c.field}>
          <span className="text-xs">{c.field}</span>
          <Input
            className="min-w-24 flex-1"
            aria-label={"Header for " + c.field}
            maxLength={200}
            value={c.header}
            onChange={(e) =>
              update({ columns: draft.columns.map((v, j) => (j === i ? { ...v, header: e.target.value } : v)) })
            }
          />
          <Button type="button" size="sm" variant="outline" disabled={i === 0} onClick={() => move(i, -1)}>
            Up
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={i === draft.columns.length - 1}
            onClick={() => move(i, 1)}
          >
            Down
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => update({ columns: draft.columns.filter((v) => v.field !== c.field) })}
          >
            Remove
          </Button>
        </div>
      ))}
      <div className="space-y-2 border-t pt-3">
        <h3 className="font-medium">Exact filters (AND)</h3>
        {draft.filters.map((f) => (
          <div className="flex items-center justify-between gap-2 text-sm" key={f.field}>
            <span>
              {f.field} = {JSON.stringify(f.equals)}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => update({ filters: draft.filters.filter((v) => v.field !== f.field) })}
            >
              Remove
            </Button>
          </div>
        ))}
        <select
          aria-label="Filter field"
          className="w-full rounded border bg-background p-2"
          value={filterField}
          onChange={(e) => setFilterField(e.target.value)}
        >
          <option value="">Choose field</option>
          {columns.map((c) => (
            <option key={c.key} value={c.key}>
              {c.key} · {c.type}
            </option>
          ))}
        </select>
        <Input
          aria-label="Filter value"
          value={filterValue}
          disabled={nullFilter}
          onChange={(e) => setFilterValue(e.target.value)}
        />
        <label className="block text-sm">
          <input type="checkbox" checked={nullFilter} onChange={(e) => setNullFilter(e.target.checked)} /> Match null
          (not zero or empty text)
        </label>
        <Button type="button" variant="outline" disabled={!filterField} onClick={addFilter}>
          Set filter
        </Button>
      </div>
      <div className="space-y-2 border-t pt-3">
        <h3 className="font-medium">Totals and units</h3>
        {draft.totals.map((t) => (
          <div key={t.targetField} className="flex justify-between gap-2 text-sm">
            <span>
              {t.targetField} · {t.operation}
              {t.operation === "sum" ? " · " + (t.unit.kind === "currency" ? t.unit.code : t.unit.label) : ""}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => update({ totals: draft.totals.filter((v) => v.targetField !== t.targetField) })}
            >
              Remove
            </Button>
          </div>
        ))}
        <select
          aria-label="Total target"
          className="w-full rounded border bg-background p-2"
          value={totalField}
          onChange={(e) => setTotalField(e.target.value)}
        >
          <option value="">Choose numeric output column</option>
          {draft.columns
            .slice(1)
            .filter((c) => columns.some((v) => v.key === c.field && (v.type === "integer" || v.type === "decimal")))
            .map((c) => (
              <option key={c.field} value={c.field}>
                {c.header}
              </option>
            ))}
        </select>
        <select
          aria-label="Total operation"
          className="w-full rounded border bg-background p-2"
          value={operation}
          onChange={(e) => setOperation(e.target.value === "count" ? "count" : "sum")}
        >
          <option value="sum">Sum</option>
          <option value="count">Record count</option>
        </select>
        {operation === "sum" && (
          <>
            <select
              aria-label="Total unit kind"
              className="w-full rounded border bg-background p-2"
              value={unitKind}
              onChange={(e) => {
                setUnitKind(e.target.value === "quantity" ? "quantity" : "currency");
                setUnit("");
              }}
            >
              <option value="currency">Currency</option>
              <option value="quantity">Quantity</option>
            </select>
            <Input
              aria-label={unitKind === "currency" ? "Currency code" : "Quantity unit"}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
            {unitKind === "currency" && (
              <select
                aria-label="Currency field"
                className="w-full rounded border bg-background p-2"
                value={currencyField}
                onChange={(e) => setCurrencyField(e.target.value)}
              >
                <option value="">Choose currency field</option>
                {columns
                  .filter((c) => c.type === "text")
                  .map((c) => (
                    <option key={c.key}>{c.key}</option>
                  ))}
              </select>
            )}
          </>
        )}
        <Button type="button" variant="outline" disabled={!totalField} onClick={addTotal}>
          Set total
        </Button>
      </div>
      <label className="block text-sm">
        <input type="checkbox" checked={draft.allowEmpty} onChange={(e) => update({ allowEmpty: e.target.checked })} />{" "}
        Allow empty table
      </label>
      <label className="block text-sm">
        Footer label
        <Input value={draft.footerLabel} onChange={(e) => update({ footerLabel: e.target.value })} />
      </label>
      <label className="block text-sm">
        Empty label
        <Input value={draft.emptyLabel} onChange={(e) => update({ emptyLabel: e.target.value })} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        type="button"
        disabled={!columns.length}
        onClick={() => {
          try {
            if (onApply(checkedTable(draft, columns))) setError("");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Invalid table mapping");
          }
        }}
      >
        Apply table mapping
      </Button>
    </fieldset>
  );
}
