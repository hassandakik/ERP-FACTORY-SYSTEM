import type { TemplateBinding, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import { EditorGrid } from "./EditorGrid";
import { FormattingEditor } from "./FormattingEditor";
import { ImportedMappingReview } from "./ImportedMappingReview";
import { SheetControls } from "./ReportLayoutSheetControls";
import { CellToolbar, type NewSectionKind } from "./ReportLayoutEditorPanels";
import { InsertAnalysisPanel, SelectedSectionPanel } from "./SelectedSectionPanel";
import type { MappingCatalog } from "./mappingModel";
import { newEditorKey } from "./editorModel";
import type { EditorHistoryState, EditorSelection } from "./useEditorSession";

function newSection(
  kind: NewSectionKind,
  key: string,
  anchor: { row: number; column: number },
  binding: TemplateBinding | undefined
) {
  if (kind === "label") return { key, kind, anchor, text: "New label", span: 1 };
  if (kind === "pending") return { key, kind, anchor, label: "Map this section" };
  return { key, kind, anchor, bindingKey: binding?.key, columns: [{ field: "recordId", header: "Record ID" }] };
}
interface Props {
  doc: EditorHistoryState;
  selection: EditorSelection;
  sheet: TemplateWorksheet;
  mappingCatalog?: MappingCatalog;
}
/** Editing surface for the active worksheet: sheet controls, cell cursor, grid and section panels. */
export function SheetWorkspace({ doc, selection, sheet, mappingCatalog }: Props) {
  const { definition, disabled, apply } = doc;
  const { section, row, column, bindingKey, setSectionKey } = selection;
  const addSection = (kind: NewSectionKind) => {
    const key = newEditorKey(
      "section",
      sheet.sections.map((s) => s.key)
    );
    const binding = definition.bindings.find((b) => b.key === bindingKey);
    if (kind === "table" && !binding) {
      doc.setError("Add a binding before inserting a table.");
      return;
    }
    const next = newSection(kind, key, { row, column }, binding);
    if (apply({ kind: "put-section", sheetKey: sheet.key, section: next })) setSectionKey(key);
  };
  return (
    <>
      <SheetControls
        key={JSON.stringify([sheet.key, sheet.name])}
        sheetKey={sheet.key}
        name={sheet.name}
        disabled={disabled}
        apply={apply}
      />
      <CellToolbar definition={definition} selection={selection} disabled={disabled} addSection={addSection} />
      <EditorGrid
        sheet={sheet}
        row={row}
        column={column}
        selectedKey={section?.key ?? null}
        onSelect={selection.selectCell}
      />
      <div className="grid gap-3 lg:grid-cols-2">
        {section && (
          <SelectedSectionPanel
            definition={definition}
            sheet={sheet}
            section={section}
            mappingCatalog={mappingCatalog}
            bindingKey={bindingKey}
            disabled={disabled}
            apply={apply}
            onRemoved={() => setSectionKey(null)}
          />
        )}
        {definition.origin === "imported" && (
          <ImportedMappingReview
            key={JSON.stringify(["import-review", sheet.key, section?.key, sheet.formatting])}
            definition={definition}
            sheet={sheet}
            sectionKey={section?.key ?? null}
            disabled={disabled}
            apply={apply}
          />
        )}
        <FormattingEditor
          key={JSON.stringify(["formatting", sheet.key, sheet.formatting, section?.key])}
          sheet={sheet}
          sectionKey={section?.kind === "pending" ? null : (section?.key ?? null)}
          disabled={disabled}
          apply={apply}
        />
      </div>
      <InsertAnalysisPanel
        definition={definition}
        sheet={sheet}
        anchor={{ row, column }}
        disabled={disabled}
        apply={apply}
        onInserted={setSectionKey}
      />
    </>
  );
}
