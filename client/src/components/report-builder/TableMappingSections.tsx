import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ReportSourceColumn } from "@shared/reportBuilder/dataSources";
import type { TemplateTable } from "@shared/reportBuilder/templateDefinition";
import { parseFilterValue } from "./mappingModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderText, reportBuilderCatalog } from "@/i18n/catalog/report-builder";

interface SectionProps {
  columns: readonly ReportSourceColumn[];
  draft: TemplateTable;
  update: (patch: Partial<TemplateTable>) => void;
}
interface ErrorSectionProps extends SectionProps {
  setError: (message: string) => void;
}

function movedColumns(columns: TemplateTable["columns"], index: number, delta: number) {
  const next = [...columns],
    target = index + delta;
  if (target < 0 || target >= next.length) return null;
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}
export function TableColumnsEditor({ columns, draft, update }: SectionProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [field, setField] = useState("");
  function move(index: number, delta: number) {
    const next = movedColumns(draft.columns, index, delta);
    if (next) update({ columns: next });
  }
  return (
    <>
      <div className="flex gap-2">
        <select
          aria-label={t("report-builder.availableField")}
          className="min-w-0 flex-1 rounded border bg-background p-2"
          value={field}
          onChange={(e) => setField(e.target.value)}
        >
          <option value="">{t("report-builder.selectField")}</option>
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
          {t("report-builder.addColumn")}
        </Button>
      </div>
      {draft.columns.map((c, i) => (
        <div className="flex flex-wrap items-center gap-1" key={c.field}>
          <span className="text-xs">{c.field}</span>
          <Input
            className="min-w-24 flex-1"
            aria-label={reportBuilderText("report-builder.headerForField", { field: c.field })}
            maxLength={200}
            value={c.header}
            onChange={(e) =>
              update({ columns: draft.columns.map((v, j) => (j === i ? { ...v, header: e.target.value } : v)) })
            }
          />
          <Button type="button" size="sm" variant="outline" disabled={i === 0} onClick={() => move(i, -1)}>
            {t("report-builder.up")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={i === draft.columns.length - 1}
            onClick={() => move(i, 1)}
          >
            {t("report-builder.down")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => update({ columns: draft.columns.filter((v) => v.field !== c.field) })}
          >
            {t("report-builder.remove")}
          </Button>
        </div>
      ))}
    </>
  );
}

export function TableFiltersEditor({ columns, draft, update, setError }: ErrorSectionProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [filterField, setFilterField] = useState(""),
    [filterValue, setFilterValue] = useState(""),
    [nullFilter, setNullFilter] = useState(false);
  function addFilter() {
    try {
      const column = columns.find((c) => c.key === filterField);
      if (!column) throw Error(t("report-builder.selectFilterField"));
      const equals = parseFilterValue(column, filterValue, nullFilter);
      update({ filters: [...draft.filters.filter((f) => f.field !== filterField), { field: filterField, equals }] });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("report-builder.invalidFilter"));
    }
  }
  return (
    <div className="space-y-2 border-t pt-3">
      <h3 className="font-medium">{t("report-builder.exactFilters")}</h3>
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
            {t("report-builder.remove")}
          </Button>
        </div>
      ))}
      <select
        aria-label={t("report-builder.filterField")}
        className="w-full rounded border bg-background p-2"
        value={filterField}
        onChange={(e) => setFilterField(e.target.value)}
      >
        <option value="">{t("report-builder.chooseField")}</option>
        {columns.map((c) => (
          <option key={c.key} value={c.key}>
            {c.key} · {c.type}
          </option>
        ))}
      </select>
      <Input
        aria-label={t("report-builder.filterValue")}
        value={filterValue}
        disabled={nullFilter}
        onChange={(e) => setFilterValue(e.target.value)}
      />
      <label className="block text-sm">
        <input type="checkbox" checked={nullFilter} onChange={(e) => setNullFilter(e.target.checked)} />{" "}
        {t("report-builder.matchNullNotZero")}
      </label>
      <Button type="button" variant="outline" disabled={!filterField} onClick={addFilter}>
        {t("report-builder.setFilter")}
      </Button>
    </div>
  );
}
