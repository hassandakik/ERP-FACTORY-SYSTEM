import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TemplateDefinition, TemplateTable } from "@shared/reportBuilder/templateDefinition";
import { checkedTable, mappedColumns, type MappingCatalog } from "./mappingModel";
import { TableColumnsEditor, TableFiltersEditor } from "./TableMappingSections";
import { TableTotalsEditor } from "./TableTotalsEditor";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";
interface Props {
  table: TemplateTable;
  definition: TemplateDefinition;
  catalog: MappingCatalog;
  disabled: boolean;
  onApply: (table: TemplateTable) => boolean;
}
export function TableMappingEditor({ table, definition, catalog, disabled, onApply }: Props) {
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  const [draft, setDraft] = useState(() => structuredClone(table));
  const [error, setError] = useState("");
  const columns = mappedColumns(draft, definition, catalog);
  const update = (patch: Partial<TemplateTable>) => setDraft({ ...draft, ...patch });
  const apply = () => {
    try {
      if (onApply(checkedTable(draft, columns))) setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid table mapping");
    }
  };
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded border p-3">
      <legend className="px-1 font-medium">{t("report-builder.tableFieldMapping")}</legend>
      <p className="text-xs text-muted-foreground">
        {tNode("report-builder.sourceDerivedFields", { bindingKey: draft.bindingKey })}
      </p>
      {!columns.length && <p role="alert">{t("report-builder.sourceDescriptor")}</p>}
      <TableColumnsEditor columns={columns} draft={draft} update={update} />
      <TableFiltersEditor columns={columns} draft={draft} update={update} setError={setError} />
      <TableTotalsEditor columns={columns} draft={draft} update={update} setError={setError} />
      <label className="block text-sm">
        <input type="checkbox" checked={draft.allowEmpty} onChange={(e) => update({ allowEmpty: e.target.checked })} />{" "}
        {t("report-builder.allowEmptyTable")}
      </label>
      <label className="block text-sm">
        {t("report-builder.footerLabel")}
        <Input value={draft.footerLabel} onChange={(e) => update({ footerLabel: e.target.value })} />
      </label>
      <label className="block text-sm">
        {t("report-builder.emptyLabel")}
        <Input value={draft.emptyLabel} onChange={(e) => update({ emptyLabel: e.target.value })} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
      <Button type="button" disabled={!columns.length} onClick={apply}>
        {t("report-builder.applyTableMapping")}
      </Button>
    </fieldset>
  );
}
