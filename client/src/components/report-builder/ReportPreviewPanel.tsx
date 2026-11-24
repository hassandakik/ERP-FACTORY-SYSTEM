import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type {
  GenerateReportCommand,
  ReportGenerationResult,
  ReportPreviewPage,
  ReportPreviewPageCommand,
} from "@shared/reportBuilder/generationCommands";
import { OriginalComparisonPanel } from "./OriginalComparisonPanel";
import type { BaselineComparisonCommand, BaselineComparisonResult } from "@shared/reportBuilder/baselineCommands";
import { ReportDeliveryPanel, type ReportDeliveryUiAdapter } from "./ReportDeliveryPanel";
import type { DownloadedReport } from "./reportPanelWork";
import { runHasReadableArtifact, usePreviewActions } from "./useReportPreviewActions";
import { PreviewPageView, ReportingPeriodInputs } from "./ReportPreviewGrid";
export interface ReportPreviewAdapter {
  generate(command: GenerateReportCommand): Promise<ReportGenerationResult>;
  readPage(command: ReportPreviewPageCommand): Promise<ReportPreviewPage>;
  download(input: { runId: string }): Promise<DownloadedReport>;
  compareOriginal?(input: BaselineComparisonCommand, file: File): Promise<BaselineComparisonResult>;
  publish?(input: {
    templateId: string;
    expectedLatestVersionId: string;
    previewRunId: string;
    acknowledgeWarnings: boolean;
  }): Promise<{ id: string; state: string }>;
}
export interface ReportPreviewPanelProps {
  templateId: string;
  versionId: string;
  adapter: ReportPreviewAdapter;
  disabled: boolean;
  published?: boolean;
  deliveryAdapter?: ReportDeliveryUiAdapter;
  canPublish?: boolean;
  onPublished?: () => void;
}
function runStatusLabel(run: ReportGenerationResult) {
  if (run.previewReady) return "Preview only — not approved for delivery";
  if (run.state === "validated") return "Validated report";
  return run.state === "blocked" ? "Generation blocked" : "Generation failed";
}
function PublishControls({
  warningCount,
  acknowledgeWarnings,
  onAcknowledge,
  onPublish,
}: {
  warningCount: number;
  acknowledgeWarnings: boolean;
  onAcknowledge: (value: boolean) => void;
  onPublish: () => void;
}) {
  return (
    <div className="space-y-2 rounded border p-2">
      {warningCount > 0 && (
        <label className="block">
          <input type="checkbox" checked={acknowledgeWarnings} onChange={(e) => onAcknowledge(e.target.checked)} /> I
          reviewed the validation warnings for this draft.
        </label>
      )}
      <Button type="button" disabled={warningCount > 0 && !acknowledgeWarnings} onClick={onPublish}>
        Publish validated draft
      </Button>
    </div>
  );
}
function RunSummary({ run, publishControls }: { run: ReportGenerationResult; publishControls: ReactNode }) {
  return (
    <>
      <p role="status">{runStatusLabel(run)}</p>
      {run.issues.map((i, index) => (
        <p key={index} className={i.severity === "error" ? "text-destructive" : "text-muted-foreground"}>
          {i.code}
          {i.sheetKey ? " · " + i.sheetKey : ""}
          {i.sectionKey ? " · " + i.sectionKey : ""}
        </p>
      ))}
      {run.artifactSha256 && <p className="break-all text-xs">Artifact SHA-256: {run.artifactSha256}</p>}
      {run.quality && (
        <p>
          Quality checks passed · {run.quality.checkedCells} cells · {run.quality.checkedDatasets} datasets ·{" "}
          {run.quality.warningCount} warnings.
        </p>
      )}
      {publishControls}
    </>
  );
}
function RunFollowUpPanels({
  run,
  adapter,
  deliveryAdapter,
  disabled,
}: {
  run: ReportGenerationResult | null;
  adapter: ReportPreviewAdapter;
  deliveryAdapter?: ReportDeliveryUiAdapter;
  disabled: boolean;
}) {
  return (
    <>
      {adapter.compareOriginal && run?.artifactSha256 && run.quality && (
        <OriginalComparisonPanel key={run.runId} run={run} compare={adapter.compareOriginal} disabled={disabled} />
      )}
      {deliveryAdapter && run?.mode === "manual" && run.state === "validated" && run.artifactSha256 && (
        <ReportDeliveryPanel
          key={run.runId}
          adapter={deliveryAdapter}
          target={{ kind: "manual", runId: run.runId }}
          disabled={disabled}
        />
      )}
    </>
  );
}
type PreviewActions = ReturnType<typeof usePreviewActions>;
function publishControlsVisible(
  { canPublish, adapter, published }: ReportPreviewPanelProps,
  run: ReportGenerationResult,
  publishedHere: boolean
) {
  return !!(canPublish && adapter.publish && run.previewReady && !published && !publishedHere);
}
function GenerateButtons({ p, canGenerateValidated }: { p: PreviewActions; canGenerateValidated: boolean }) {
  const periodMissing = !p.date || !p.timezone.trim();
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" disabled={periodMissing} onClick={() => p.generate("preview")}>
        Generate preview
      </Button>
      {canGenerateValidated && (
        <Button type="button" variant="outline" disabled={periodMissing} onClick={() => p.generate("manual")}>
          Generate validated report
        </Button>
      )}
      {p.run && runHasReadableArtifact(p.run) && (
        <Button type="button" variant="outline" onClick={p.download}>
          Download same XLSX
        </Button>
      )}
    </div>
  );
}
function RunSection({ p, run, showPublish }: { p: PreviewActions; run: ReportGenerationResult; showPublish: boolean }) {
  return (
    <div className="space-y-2 text-sm">
      <RunSummary
        run={run}
        publishControls={
          showPublish &&
          run.quality && (
            <PublishControls
              warningCount={run.quality.warningCount}
              acknowledgeWarnings={p.acknowledgeWarnings}
              onAcknowledge={p.setAcknowledgeWarnings}
              onPublish={p.publish}
            />
          )
        }
      />
      {p.publishedHere && <p role="status">Draft published.</p>}
    </div>
  );
}
export function ReportPreviewPanel(props: ReportPreviewPanelProps) {
  const { adapter, disabled, published, deliveryAdapter } = props;
  const p = usePreviewActions(props);
  const { run, page } = p;
  const { busy, error } = p.work;
  return (
    <section className="space-y-3 rounded border p-3" aria-label="Report preview and download">
      <h3 className="font-medium">Preview and generate Excel</h3>
      <p className="text-sm text-muted-foreground">
        Uses the saved version only. Preview files are not approved for delivery. The grid shows stored cell values, not
        Excel's formatted display (dates may be serial numbers).
      </p>
      {disabled && <p className="text-sm">Save your edits before generating a preview.</p>}
      <fieldset disabled={disabled || busy} className="space-y-3">
        <ReportingPeriodInputs
          date={p.date}
          timezone={p.timezone}
          onDate={p.changeDate}
          onTimezone={p.changeTimezone}
        />
        <GenerateButtons p={p} canGenerateValidated={!!(published || p.publishedHere)} />
        {run && <RunSection p={p} run={run} showPublish={publishControlsVisible(props, run, p.publishedHere)} />}
        {page && <PreviewPageView page={page} navigate={p.navigate} />}
      </fieldset>
      <RunFollowUpPanels run={run} adapter={adapter} deliveryAdapter={deliveryAdapter} disabled={disabled || busy} />
      {busy && <p role="status">Processing report…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
