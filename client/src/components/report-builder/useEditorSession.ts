import { useRef, useState } from "react";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import {
  buildEditorSave,
  initEditor,
  recordEditorCommand,
  redoEditor,
  undoEditor,
  type EditorCommand,
} from "./editorModel";
import { reportBuilderText } from "@/i18n/catalog/report-builder";

/** Undoable template definition with saved-state tracking; edits are refused while read only or saving. */
export function useEditorHistory(initialDefinition: TemplateDefinition, readOnly: boolean | undefined) {
  const [history, setHistory] = useState(() => initEditor(initialDefinition));
  const [saved, setSaved] = useState(() => JSON.stringify(history.present));
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const savingRef = useRef(false);
  const definition = history.present;
  const dirty = JSON.stringify(definition) !== saved;
  const disabled = !!readOnly || saving;
  const apply = (command: EditorCommand): boolean => {
    if (disabled || savingRef.current) return false;
    try {
      setHistory(recordEditorCommand(history, command));
      setError("");
      setNotice("");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : reportBuilderText("report-builder.invalidEdit"));
      return false;
    }
  };
  // The "saved" notice describes the state just left, so stepping through history withdraws it.
  const step = (move: typeof undoEditor) => {
    setHistory(move(history));
    setNotice("");
  };
  return {
    history,
    definition,
    dirty,
    disabled,
    saving,
    setSaving,
    savingRef,
    setSaved,
    error,
    setError,
    notice,
    setNotice,
    apply,
    undo: () => step(undoEditor),
    redo: () => step(redoEditor),
  };
}
export type EditorHistoryState = ReturnType<typeof useEditorHistory>;

const VERSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isNewVersionAck(result: { id: string } | undefined | null, version: string): result is { id: string } {
  return !!result && VERSION_ID.test(result.id) && result.id !== version;
}
interface DraftSaveOptions {
  templateId: string;
  latestVersionId: string;
  sourceArtifactId: string | null;
  onSave?: (command: ReturnType<typeof buildEditorSave>) => Promise<{ id: string }>;
}
/** Saves the current draft against the optimistic version token and advances it only on a valid acknowledgement. */
export function useDraftSave(
  doc: EditorHistoryState,
  { templateId, latestVersionId, sourceArtifactId, onSave }: DraftSaveOptions
) {
  const [version, setVersion] = useState(latestVersionId);
  const save = async () => {
    if (!onSave || doc.disabled || !doc.dirty || doc.savingRef.current) return;
    doc.savingRef.current = true;
    doc.setSaving(true);
    doc.setError("");
    doc.setNotice("");
    try {
      const command = buildEditorSave(templateId, version, sourceArtifactId, doc.definition);
      const result = await onSave(command);
      // Validate version acknowledgement before advancing optimistic token.
      if (!isNewVersionAck(result, version))
        throw new Error(reportBuilderText("report-builder.invalidSaveAcknowledgement"));
      setVersion(result.id);
      doc.setSaved(JSON.stringify(command.definition));
      doc.setNotice(reportBuilderText("report-builder.newDraftVersionSaved"));
    } catch {
      doc.setError(reportBuilderText("report-builder.draftWasNotConfirmed"));
    } finally {
      doc.savingRef.current = false;
      doc.setSaving(false);
    }
  };
  return { version, save };
}

/** Selected worksheet, section, table source binding and cell cursor. */
export function useEditorSelection(definition: TemplateDefinition) {
  const [sheetKey, setSheetKey] = useState(definition.worksheets[0]?.key ?? "");
  const [sectionKey, setSectionKey] = useState<string | null>(null);
  const [bindingKey, setBindingKey] = useState("");
  const [row, setRow] = useState(1),
    [column, setColumn] = useState(1);
  const sheet = definition.worksheets.find((s) => s.key === sheetKey) ?? definition.worksheets[0];
  const section = sheet?.sections.find((s) => s.key === sectionKey);
  const selectSheet = (key: string) => {
    setSheetKey(key);
    setSectionKey(null);
    setRow(1);
    setColumn(1);
  };
  const selectCell = (r: number, c: number, key: string | null) => {
    setRow(r);
    setColumn(c);
    setSectionKey(key);
  };
  return {
    sheet,
    section,
    setSectionKey,
    bindingKey,
    setBindingKey,
    row,
    setRow,
    column,
    setColumn,
    selectSheet,
    selectCell,
  };
}
export type EditorSelection = ReturnType<typeof useEditorSelection>;

export function nextSheetName(definition: TemplateDefinition): string {
  let i = 1;
  while (definition.worksheets.some((s) => s.name.toLowerCase() === ("Sheet " + i).toLowerCase())) i++;
  return "Sheet " + i;
}
