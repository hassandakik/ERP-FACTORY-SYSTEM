import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import type { MappingCatalog, MappingAdapter } from "./mappingModel";
import { newEditorKey, type EditorCommand } from "./editorModel";
import { bindingPeriod, buildSourceBinding, datedSources } from "./sourceBindingModel";
import { useSourceMappingDraft } from "./useSourceMappingDraft";
import { BindingList, SourceScopeFields, SourceSelect } from "./SourceMappingSections";
import { FxClosingFields, SourcePeriodFields } from "./SourcePeriodFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";
interface Props {
  templateId: string;
  definition: TemplateDefinition;
  catalog: MappingCatalog;
  adapter?: MappingAdapter;
  disabled: boolean;
  apply: (c: EditorCommand) => boolean;
}
export function SourceMappingEditor({ templateId, definition, catalog, adapter, disabled, apply }: Props) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const draft = useSourceMappingDraft();
  const { source, error } = draft;
  const descriptor = catalog.sources.find((s) => s.id === source);
  function add() {
    try {
      if (!source || !descriptor) throw Error(t("report-builder.selectASource"));
      const key = newEditorKey(
        "source",
        definition.bindings.map((b) => b.key)
      );
      const binding = buildSourceBinding({
        ...draft,
        key,
        source,
        period: bindingPeriod(source, draft.period, draft.from, draft.asOf),
        catalog,
        templateId,
        fx: { mode: draft.fxMode, currency: draft.currency, age: draft.age },
      });
      if (apply({ kind: "replace-bindings", bindings: [...definition.bindings, binding] })) draft.resetAfterAdd();
    } catch (e) {
      draft.setError(e instanceof Error ? e.message : t("report-builder.invalidSourceSelection"));
    }
  }
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded border p-3">
      <legend className="px-1 font-medium">{t("report-builder.dataSourceMapping")}</legend>
      <BindingList definition={definition} apply={apply} />
      <SourceSelect catalog={catalog} draft={draft} />
      {descriptor && (
        <p className="text-sm text-muted-foreground">
          {descriptor.notes} · {descriptor.basis}
        </p>
      )}
      <SourceScopeFields catalog={catalog} adapter={adapter} disabled={disabled} draft={draft} />
      {source && datedSources.has(source) && <SourcePeriodFields draft={draft} />}
      {source === "account-fx-closing" && <FxClosingFields draft={draft} />}
      <Button type="button" disabled={!source} onClick={add}>
        {t("report-builder.addSourceBinding")}
      </Button>
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
    </fieldset>
  );
}
