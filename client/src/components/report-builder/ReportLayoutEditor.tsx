import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
import { EditorGrid } from "./EditorGrid";
import { SectionEditor } from "./SectionEditor";
import { FormattingEditor } from "./FormattingEditor";
import { ImportedMappingReview } from "./ImportedMappingReview";
import { ReportPreviewPanel, type ReportPreviewAdapter } from "./ReportPreviewPanel";
import { ReportSchedulePanel, type ReportScheduleAdapter } from "./ReportSchedulePanel";
import { ReportDeliveryPanel, type ReportDeliveryUiAdapter } from "./ReportDeliveryPanel";
import { ReportHistoryPanel, type ReportHistoryAdapter } from "./ReportHistoryPanel";
import { SourceMappingEditor } from "./SourceMappingEditor";
import { TableMappingEditor } from "./TableMappingEditor";
import { FinancialMappingEditor } from "./FinancialMappingEditor";
import { FormulaMappingEditor } from "./FormulaMappingEditor";
import { BindingConfig, SheetControls } from "./ReportLayoutSheetControls";
import type { MappingCatalog, MappingAdapter } from "./mappingModel";
import {
  buildEditorSave,
  initEditor,
  newEditorKey,
  recordEditorCommand,
  redoEditor,
  undoEditor,
  type EditorCommand,
} from "./editorModel";

export interface ReportLayoutEditorProps {
  templateId: string;
  latestVersionId: string;
  sourceArtifactId: string | null;
  initialDefinition: TemplateDefinition;
  readOnly?: boolean;
  // Workspace must change this key when the authenticated principal or company changes.
  sessionScopeKey: string;
  mappingCatalog?: MappingCatalog;
  mappingAdapter?: MappingAdapter;
  previewAdapter?: ReportPreviewAdapter;
  scheduleAdapter?: ReportScheduleAdapter;
  deliveryAdapter?: ReportDeliveryUiAdapter;
  historyAdapter?: ReportHistoryAdapter;
  canPublish?: boolean;
  onPublished?: (versionId: string) => void;
  published?: boolean;
  // Supplied only by a future authenticated workspace adapter; this component
  // does not construct grants, call a raw data endpoint or store private data.
  onSave?: (command: ReturnType<typeof buildEditorSave>) => Promise<{ id: string }>;
}
export function ReportLayoutEditor(props: ReportLayoutEditorProps) {
  // Remount on template/version selection, never carry unsaved state between tenants/templates.
  return (
    <EditorSession
      key={JSON.stringify([props.sessionScopeKey, props.templateId, props.latestVersionId, props.sourceArtifactId])}
      {...props}
    />
  );
}
function EditorSession({
  templateId,
  latestVersionId,
  sourceArtifactId,
  initialDefinition,
  readOnly,
  onSave,
  mappingCatalog,
  mappingAdapter,
  previewAdapter,
  published,
  scheduleAdapter,
  deliveryAdapter,
  historyAdapter,
  canPublish,
  onPublished,
}: ReportLayoutEditorProps) {
  const [history, setHistory] = useState(() => initEditor(initialDefinition));
  const [saved, setSaved] = useState(() => JSON.stringify(history.present));
  const [version, setVersion] = useState(latestVersionId);
  const [sheetKey, setSheetKey] = useState(history.present.worksheets[0]?.key ?? "");
  const [sectionKey, setSectionKey] = useState<string | null>(null);
  const [bindingKey, setBindingKey] = useState("");
  const [row, setRow] = useState(1),
    [column, setColumn] = useState(1);
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const savingRef = useRef(false);
  const definition = history.present;
  const sheet = definition.worksheets.find((s) => s.key === sheetKey) ?? definition.worksheets[0];
  const section = sheet?.sections.find((s) => s.key === sectionKey);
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
      setError(e instanceof Error ? e.message : "Invalid edit");
      return false;
    }
  };
  const selectSheet = (key: string) => {
    setSheetKey(key);
    setSectionKey(null);
    setRow(1);
    setColumn(1);
  };
  const addSheet = () => {
    const key = newEditorKey(
      "sheet",
      definition.worksheets.map((s) => s.key)
    );
    let i = 1;
    while (definition.worksheets.some((s) => s.name.toLowerCase() === ("Sheet " + i).toLowerCase())) i++;
    if (apply({ kind: "add-sheet", key, name: "Sheet " + i })) selectSheet(key);
  };
  const addSection = (kind: "label" | "pending" | "table") => {
    if (!sheet) return;
    const key = newEditorKey(
      "section",
      sheet.sections.map((s) => s.key)
    );
    const anchor = { row, column };
    const binding = definition.bindings.find((b) => b.key === bindingKey);
    if (kind === "table" && !binding) {
      setError("Add a binding before inserting a table.");
      return;
    }
    const next =
      kind === "label"
        ? { key, kind, anchor, text: "New label", span: 1 }
        : kind === "pending"
          ? { key, kind, anchor, label: "Map this section" }
          : { key, kind, anchor, bindingKey: binding?.key, columns: [{ field: "recordId", header: "Record ID" }] };
    if (apply({ kind: "put-section", sheetKey: sheet.key, section: next })) setSectionKey(key);
  };
  const save = async () => {
    if (!onSave || disabled || !dirty || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const command = buildEditorSave(templateId, version, sourceArtifactId, definition);
      const result = await onSave(command);
      // Validate version acknowledgement before advancing optimistic token.
      if (
        !result ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.id) ||
        result.id === version
      )
        throw new Error("Invalid save acknowledgement");
      setVersion(result.id);
      setSaved(JSON.stringify(command.definition));
      setNotice("New draft version saved.");
    } catch {
      setError(
        "Draft was not confirmed saved. Your edits are retained; refresh the server version before retrying a conflict."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  return (
    <section className="space-y-4" aria-label="Report layout editor">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">Report layout editor</h2>
        <span role="status" className="text-sm text-muted-foreground">
          {readOnly ? "Read only" : dirty ? "Unsaved changes" : "Saved draft"}
        </span>
        <Button
          type="button"
          variant="outline"
          disabled={disabled || !history.past.length}
          onClick={() => setHistory(undoEditor(history))}
        >
          Undo
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={disabled || !history.future.length}
          onClick={() => setHistory(redoEditor(history))}
        >
          Redo
        </Button>
        <Button type="button" disabled={disabled || !onSave || !dirty} onClick={() => void save()}>
          {saving ? "Saving…" : "Save draft"}
        </Button>
      </div>
      {!onSave && !readOnly && <p className="text-sm text-muted-foreground">Draft persistence is not connected.</p>}
      {definition.origin === "imported" && (
        <p className="rounded border p-2 text-sm">
          Imported layout · {definition.importReview === "reviewed" ? "reviewed" : "review pending"}. The original
          sanitized style artifact remains attached; actual formatting requires generation preview.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap gap-2" aria-label="Worksheets">
        {definition.worksheets.map((s) => (
          <Button
            type="button"
            key={s.key}
            variant={sheet?.key === s.key ? "default" : "outline"}
            aria-pressed={sheet?.key === s.key}
            onClick={() => selectSheet(s.key)}
          >
            {s.name}
          </Button>
        ))}
        <Button type="button" variant="outline" disabled={disabled} onClick={addSheet}>
          Add worksheet
        </Button>
      </div>
      {sheet && (
        <>
          <SheetControls
            key={JSON.stringify([sheet.key, sheet.name])}
            sheetKey={sheet.key}
            name={sheet.name}
            disabled={disabled}
            apply={apply}
          />
          <div className="flex flex-wrap items-end gap-2">
            <label className="w-28 text-sm">
              Go to row
              <Input
                type="number"
                min={1}
                max={L.rows}
                value={row}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isInteger(n) && n >= 1 && n <= L.rows) setRow(n);
                }}
              />
            </label>
            <label className="w-28 text-sm">
              Go to column
              <Input
                type="number"
                min={1}
                max={L.columns}
                value={column}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isInteger(n) && n >= 1 && n <= L.columns) setColumn(n);
                }}
              />
            </label>
            <Button type="button" variant="outline" disabled={disabled} onClick={() => addSection("label")}>
              Add label
            </Button>
            <Button type="button" variant="outline" disabled={disabled} onClick={() => addSection("pending")}>
              Add placeholder
            </Button>
            <label className="text-sm">
              Table source
              <select
                className="block rounded border bg-background p-2"
                disabled={disabled}
                value={definition.bindings.some((b) => b.key === bindingKey) ? bindingKey : ""}
                onChange={(e) => setBindingKey(e.target.value)}
              >
                <option value="">Select binding</option>
                {definition.bindings.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.key} · {b.source}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              variant="outline"
              disabled={disabled || !definition.bindings.some((b) => b.key === bindingKey)}
              onClick={() => addSection("table")}
            >
              Add table
            </Button>
          </div>
          <EditorGrid
            sheet={sheet}
            row={row}
            column={column}
            selectedKey={section?.key ?? null}
            onSelect={(r, c, key) => {
              setRow(r);
              setColumn(c);
              setSectionKey(key);
            }}
          />
          <div className="grid gap-3 lg:grid-cols-2">
            {section && (
              <div className="space-y-2">
                <SectionEditor
                  key={JSON.stringify([sheet.key, section])}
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
                    key={JSON.stringify([sheet.key, section])}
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
                    onClick={() =>
                      apply({
                        kind: "put-section",
                        sheetKey: sheet.key,
                        section: {
                          key: section.key,
                          kind: "table",
                          anchor: section.anchor,
                          placement: section.placement,
                          bindingKey,
                          columns: [{ field: "recordId", header: "Record ID" }],
                        },
                      })
                    }
                  >
                    Map placeholder to selected table source
                  </Button>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  disabled={disabled}
                  onClick={() => {
                    if (apply({ kind: "remove-section", sheetKey: sheet.key, sectionKey: section.key }))
                      setSectionKey(null);
                  }}
                >
                  Remove selected section
                </Button>
              </div>
            )}
            {definition.origin === "imported" && (
              <ImportedMappingReview
                key={JSON.stringify([sheet.key, section?.key, sheet.formatting])}
                definition={definition}
                sheet={sheet}
                sectionKey={section?.key ?? null}
                disabled={disabled}
                apply={apply}
              />
            )}
            <FormattingEditor
              key={JSON.stringify([sheet.key, sheet.formatting, section?.key])}
              sheet={sheet}
              sectionKey={section?.kind === "pending" ? null : (section?.key ?? null)}
              disabled={disabled}
              apply={apply}
            />
          </div>
          <details className="space-y-2 rounded border p-3">
            <summary className="cursor-pointer font-medium">Insert financial analysis or formula</summary>
            <FinancialMappingEditor
              key={JSON.stringify([sheet.key, definition.bindings])}
              definition={definition}
              disabled={disabled}
              onApply={(financial) => {
                const key = newEditorKey(
                  "section",
                  sheet.sections.map((s) => s.key)
                );
                const ok = apply({
                  kind: "put-section",
                  sheetKey: sheet.key,
                  section: { key, kind: "financial", anchor: { row, column }, financial },
                });
                if (ok) setSectionKey(key);
                return ok;
              }}
            />
            <FormulaMappingEditor
              key={JSON.stringify(definition.worksheets)}
              definition={definition}
              disabled={disabled}
              onApply={(formula) => {
                const key = newEditorKey(
                  "section",
                  sheet.sections.map((s) => s.key)
                );
                const ok = apply({
                  kind: "put-section",
                  sheetKey: sheet.key,
                  section: { key, kind: "formula", anchor: { row, column }, formula },
                });
                if (ok) setSectionKey(key);
                return ok;
              }}
            />
          </details>
        </>
      )}
      {mappingCatalog && (
        <SourceMappingEditor
          templateId={templateId}
          definition={definition}
          catalog={mappingCatalog}
          adapter={mappingAdapter}
          disabled={disabled}
          apply={apply}
        />
      )}
      <BindingConfig
        key={JSON.stringify(definition.bindings)}
        bindings={definition.bindings}
        disabled={disabled}
        apply={apply}
      />
      {previewAdapter && !dirty && (
        <ReportPreviewPanel
          key={version}
          templateId={templateId}
          versionId={version}
          adapter={previewAdapter}
          deliveryAdapter={readOnly ? undefined : deliveryAdapter}
          disabled={saving}
          published={published && version === latestVersionId}
          canPublish={!!canPublish && !readOnly}
          onPublished={() => onPublished?.(version)}
        />
      )}
      {previewAdapter && dirty && <p className="text-sm text-muted-foreground">Save the draft before previewing it.</p>}
      {historyAdapter && <ReportHistoryPanel templateId={templateId} adapter={historyAdapter} disabled={saving} />}
      {deliveryAdapter && !dirty && !readOnly && (
        <ReportDeliveryPanel adapter={deliveryAdapter} target={{ kind: "allowlist" }} disabled={saving} />
      )}
      {scheduleAdapter && !dirty && (
        <ReportSchedulePanel
          key={version}
          templateId={templateId}
          versionId={version}
          published={!!published && version === latestVersionId}
          adapter={scheduleAdapter}
          deliveryAdapter={deliveryAdapter}
          disabled={!!readOnly || saving}
        />
      )}
    </section>
  );
}
