import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import type { ReportPreviewAdapter } from "./ReportPreviewPanel";
import type { ReportScheduleAdapter } from "./ReportSchedulePanel";
import type { ReportDeliveryUiAdapter } from "./ReportDeliveryPanel";
import type { ReportHistoryAdapter } from "./ReportHistoryPanel";
import { SourceMappingEditor } from "./SourceMappingEditor";
import { BindingConfig } from "./ReportLayoutSheetControls";
import type { MappingCatalog, MappingAdapter } from "./mappingModel";
import { buildEditorSave, newEditorKey } from "./editorModel";
import { EditorMessages, EditorToolbar, WorksheetTabs } from "./ReportLayoutEditorPanels";
import { SheetWorkspace } from "./SheetWorkspace";
import { DraftPreviewSection, ReportAutomationSections } from "./ReportPublishingPanels";
import { nextSheetName, useDraftSave, useEditorHistory, useEditorSelection } from "./useEditorSession";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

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
function EditorSession(props: ReportLayoutEditorProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { templateId, latestVersionId, readOnly, onSave, mappingCatalog } = props;
  const doc = useEditorHistory(props.initialDefinition, readOnly);
  const { version, save } = useDraftSave(doc, {
    templateId,
    latestVersionId,
    sourceArtifactId: props.sourceArtifactId,
    onSave,
  });
  const selection = useEditorSelection(doc.definition);
  const { definition, disabled, apply } = doc;
  const { sheet } = selection;
  const addSheet = () => {
    const key = newEditorKey(
      "sheet",
      definition.worksheets.map((s) => s.key)
    );
    if (apply({ kind: "add-sheet", key, name: nextSheetName(definition) })) selection.selectSheet(key);
  };
  const savedVersion = { ...props, version, dirty: doc.dirty, saving: doc.saving };
  return (
    <section className="space-y-4" aria-label={t("report-builder.reportLayoutEditor")}>
      <EditorToolbar doc={doc} readOnly={readOnly} canSave={!!onSave} save={save} />
      <EditorMessages doc={doc} readOnly={readOnly} canSave={!!onSave} />
      <WorksheetTabs
        worksheets={definition.worksheets}
        activeKey={sheet?.key}
        disabled={disabled}
        onSelect={selection.selectSheet}
        onAdd={addSheet}
      />
      {sheet && <SheetWorkspace doc={doc} selection={selection} sheet={sheet} mappingCatalog={mappingCatalog} />}
      {mappingCatalog && (
        <SourceMappingEditor
          templateId={templateId}
          definition={definition}
          catalog={mappingCatalog}
          adapter={props.mappingAdapter}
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
      <DraftPreviewSection {...savedVersion} />
      <ReportAutomationSections {...savedVersion} />
    </section>
  );
}
