import { Button } from "@/components/ui/button";
import type { TemplateDefinition, TemplateSection, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import { SectionEditor } from "./SectionEditor";
import { TableMappingEditor } from "./TableMappingEditor";
import { FinancialMappingEditor } from "./FinancialMappingEditor";
import { FormulaMappingEditor } from "./FormulaMappingEditor";
import type { MappingCatalog } from "./mappingModel";
import { newEditorKey, type EditorCommand } from "./editorModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog, reportBuilderText } from "@/i18n/catalog/report-builder";

/** A table that takes over a placeholder's key, anchor and placement. */
function placeholderTable(section: TemplateSection, bindingKey: string) {
  return {
    key: section.key,
    kind: "table",
    anchor: section.anchor,
    placement: section.placement,
    bindingKey,
    columns: [{ field: "recordId", header: reportBuilderText("report-builder.recordId") }],
  };
}
interface SelectedProps {
  definition: TemplateDefinition;
  sheet: TemplateWorksheet;
  section: TemplateSection;
  mappingCatalog?: MappingCatalog;
  bindingKey: string;
  disabled: boolean;
  apply: (command: EditorCommand) => boolean;
  onRemoved: () => void;
}
/** Placement, mapping and removal controls for the selected section. */
export function SelectedSectionPanel({
  definition,
  sheet,
  section,
  mappingCatalog,
  bindingKey,
  disabled,
  apply,
  onRemoved,
}: SelectedProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const mapPlaceholder = () =>
    apply({ kind: "put-section", sheetKey: sheet.key, section: placeholderTable(section, bindingKey) });
  return (
    <div className="space-y-2">
      <SectionEditor
        key={JSON.stringify(["placement", sheet.key, section])}
        sheet={sheet}
        section={section}
        disabled={disabled}
        apply={apply}
      />
      {mappingCatalog && section.kind === "table" && (
        <TableMappingEditor
          key={JSON.stringify([sheet.key, section, definition.bindings])}
          table={section}
          definition={definition}
          catalog={mappingCatalog}
          disabled={disabled}
          onApply={(table) => apply({ kind: "put-section", sheetKey: sheet.key, section: table })}
        />
      )}
      {section.kind === "financial" && (
        <FinancialMappingEditor
          key={JSON.stringify(["financial", sheet.key, section])}
          definition={definition}
          section={section}
          disabled={disabled}
          onApply={(financial) =>
            apply({ kind: "put-section", sheetKey: sheet.key, section: { ...section, financial } })
          }
        />
      )}
      {section.kind === "pending" && (
        <Button
          type="button"
          variant="outline"
          disabled={disabled || !definition.bindings.some((b) => b.key === bindingKey)}
          onClick={mapPlaceholder}
        >
          {t("report-builder.mapPlaceholder")}
        </Button>
      )}
      <Button
        type="button"
        variant="destructive"
        disabled={disabled}
        onClick={() => {
          if (apply({ kind: "remove-section", sheetKey: sheet.key, sectionKey: section.key })) onRemoved();
        }}
      >
        {t("report-builder.removeSelected")}
      </Button>
    </div>
  );
}

interface InsertProps {
  definition: TemplateDefinition;
  sheet: TemplateWorksheet;
  anchor: { row: number; column: number };
  disabled: boolean;
  apply: (command: EditorCommand) => boolean;
  onInserted: (sectionKey: string) => void;
}
/** Inserts a new financial analysis or formula section at the cell cursor. */
export function InsertAnalysisPanel({ definition, sheet, anchor, disabled, apply, onInserted }: InsertProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const insert = (build: (key: string) => unknown) => {
    const key = newEditorKey(
      "section",
      sheet.sections.map((s) => s.key)
    );
    const ok = apply({ kind: "put-section", sheetKey: sheet.key, section: build(key) });
    if (ok) onInserted(key);
    return ok;
  };
  const { row, column } = anchor;
  return (
    <details className="space-y-2 rounded border p-3">
      <summary className="cursor-pointer font-medium">{t("report-builder.insertFinancial")}</summary>
      <FinancialMappingEditor
        key={JSON.stringify([sheet.key, definition.bindings])}
        definition={definition}
        disabled={disabled}
        onApply={(financial) => insert((key) => ({ key, kind: "financial", anchor: { row, column }, financial }))}
      />
      <FormulaMappingEditor
        key={JSON.stringify(definition.worksheets)}
        definition={definition}
        disabled={disabled}
        onApply={(formula) => insert((key) => ({ key, kind: "formula", anchor: { row, column }, formula }))}
      />
    </details>
  );
}
