import { ReportPreviewPanel, type ReportPreviewAdapter } from "./ReportPreviewPanel";
import { ReportSchedulePanel, type ReportScheduleAdapter } from "./ReportSchedulePanel";
import { ReportDeliveryPanel, type ReportDeliveryUiAdapter } from "./ReportDeliveryPanel";
import { ReportHistoryPanel, type ReportHistoryAdapter } from "./ReportHistoryPanel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

/** Saved-version state shared by preview, history, delivery and schedule panels. */
export interface SavedVersionState {
  templateId: string;
  version: string;
  latestVersionId: string;
  dirty: boolean;
  saving: boolean;
  readOnly?: boolean;
  published?: boolean;
  deliveryAdapter?: ReportDeliveryUiAdapter;
}
interface PreviewProps extends SavedVersionState {
  previewAdapter?: ReportPreviewAdapter;
  canPublish?: boolean;
  onPublished?: (versionId: string) => void;
}
/** Preview is only offered for a saved draft version. */
export function DraftPreviewSection(props: PreviewProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { previewAdapter, dirty, version, readOnly, published, latestVersionId, canPublish, onPublished } = props;
  if (!previewAdapter) return null;
  if (dirty) return <p className="text-sm text-muted-foreground">{t("report-builder.saveDraftBefore")}</p>;
  return (
    <ReportPreviewPanel
      key={version}
      templateId={props.templateId}
      versionId={version}
      adapter={previewAdapter}
      deliveryAdapter={readOnly ? undefined : props.deliveryAdapter}
      disabled={props.saving}
      published={published && version === latestVersionId}
      canPublish={!!canPublish && !readOnly}
      onPublished={() => onPublished?.(version)}
    />
  );
}

interface AutomationProps extends SavedVersionState {
  historyAdapter?: ReportHistoryAdapter;
  scheduleAdapter?: ReportScheduleAdapter;
}
export function ReportAutomationSections(props: AutomationProps) {
  const { templateId, version, dirty, saving, readOnly, deliveryAdapter, historyAdapter, scheduleAdapter } = props;
  return (
    <>
      {historyAdapter && <ReportHistoryPanel templateId={templateId} adapter={historyAdapter} disabled={saving} />}
      {deliveryAdapter && !dirty && !readOnly && (
        <ReportDeliveryPanel adapter={deliveryAdapter} target={{ kind: "allowlist" }} disabled={saving} />
      )}
      {scheduleAdapter && !dirty && (
        <ReportSchedulePanel
          key={version}
          templateId={templateId}
          versionId={version}
          published={!!props.published && version === props.latestVersionId}
          adapter={scheduleAdapter}
          deliveryAdapter={deliveryAdapter}
          disabled={!!readOnly || saving}
        />
      )}
    </>
  );
}
