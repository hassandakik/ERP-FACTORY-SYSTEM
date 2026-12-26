import { useState } from "react";
import {
  REPORT_OUTPUT_LIMITS as L,
  type GenerateReportCommand,
  type ReportGenerationResult,
  type ReportPreviewPage,
  type ReportPreviewPageCommand,
} from "@shared/reportBuilder/generationCommands";
import { confirmAction } from "@/components/ConfirmHost";
import { saveVerifiedReport, usePanelWork, verifyDownloadedReport, type PanelWork } from "./reportPanelWork";
import type { ReportPreviewAdapter, ReportPreviewPanelProps } from "./ReportPreviewPanel";
import { reportBuilderText, reportBuilderCatalog } from "@/i18n/catalog/report-builder";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

type PageRequest = Pick<ReportPreviewPageCommand, "sheetIndex" | "row" | "column">;
type RunRequest = Pick<GenerateReportCommand, "templateId" | "versionId" | "reportingDate" | "timezone" | "mode">;

function previewPageMismatch(response: ReportPreviewPage, result: ReportGenerationResult, at: PageRequest) {
  return (
    response.runId !== result.runId ||
    response.artifactSha256 !== result.artifactSha256 ||
    response.sheetIndex !== at.sheetIndex ||
    response.row !== at.row ||
    response.column !== at.column ||
    response.sheetNames.length < 1 ||
    response.sheetNames.length > 32 ||
    response.cells.length > L.previewRows * L.previewColumns
  );
}

function runMismatch(result: ReportGenerationResult, request: RunRequest) {
  return (
    result.templateId !== request.templateId ||
    result.versionId !== request.versionId ||
    result.mode !== request.mode ||
    result.reportingDate !== request.reportingDate ||
    result.timezone !== request.timezone
  );
}

export function runHasReadableArtifact(run: ReportGenerationResult) {
  return !!run.artifactSha256 && (run.previewReady || run.state === "validated");
}

interface PublishGate {
  canPublish?: boolean;
  published?: boolean;
  publishedHere: boolean;
  acknowledgeWarnings: boolean;
}

/** Publication requires a quality-checked preview, permission, an unpublished draft and acknowledged warnings. */
function publishAllowed(run: ReportGenerationResult, gate: PublishGate) {
  if (!run.quality || !run.previewReady || !gate.canPublish || gate.published || gate.publishedHere) return false;
  return !(run.quality.warningCount > 0 && !gate.acknowledgeWarnings);
}

async function readVerifiedPage(adapter: ReportPreviewAdapter, result: ReportGenerationResult, at: PageRequest) {
  const response = await adapter.readPage({ runId: result.runId, ...at });
  if (previewPageMismatch(response, result, at)) throw Error(reportBuilderText("report-builder.previewMismatch"));
  return response;
}

type PreviewProps = Omit<ReportPreviewPanelProps, "deliveryAdapter">;

function usePublishAction(
  { templateId, versionId, adapter, published, canPublish, onPublished }: PreviewProps,
  run: ReportGenerationResult | null,
  work: PanelWork
) {
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false),
    [publishedHere, setPublishedHere] = useState(false);
  const publish = () =>
    void work.run(async () => {
      const gate = { canPublish, published, publishedHere, acknowledgeWarnings };
      if (!run || !adapter.publish || !publishAllowed(run, gate)) return;
      const confirmed = await confirmAction({
        title: reportBuilderText("report-builder.publishThisExactSaved"),
        description: reportBuilderText("report-builder.futureReportsAreValidated"),
      });
      if (!confirmed) return;
      const response = await adapter.publish({
        templateId,
        expectedLatestVersionId: versionId,
        previewRunId: run.runId,
        acknowledgeWarnings,
      });
      if (response.id !== versionId || response.state !== "published")
        throw Error(reportBuilderText("report-builder.publicationResponseMismatch"));
      if (work.alive.current) {
        setPublishedHere(true);
        onPublished?.();
      }
    });
  return { acknowledgeWarnings, setAcknowledgeWarnings, publishedHere, publish };
}

function createVerifiedDownload(adapter: ReportPreviewAdapter, run: ReportGenerationResult | null, work: PanelWork) {
  return () =>
    void work.run(async () => {
      if (!run?.artifactSha256) return;
      const result = await adapter.download({ runId: run.runId });
      await verifyDownloadedReport(result, {
        sha256: run.artifactSha256,
        mismatch: reportBuilderText("report-builder.downloadMismatch"),
        integrityFailure: reportBuilderText("report-builder.downloadIntegrityFailure"),
      });
      if (!work.alive.current) return;
      saveVerifiedReport(result);
    });
}

export function usePreviewActions(props: PreviewProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { templateId, versionId, adapter, disabled } = props;
  const [date, setDate] = useState(""),
    [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [run, setRun] = useState<ReportGenerationResult | null>(null),
    [page, setPage] = useState<ReportPreviewPage | null>(null);
  const work = usePanelWork(disabled, t("report-builder.reportRequestFailedOr"));
  const active = work.alive;
  const publishing = usePublishAction(props, run, work);
  async function loadPage(result: ReportGenerationResult, sheetIndex: number, row: number, column: number) {
    const response = await readVerifiedPage(adapter, result, { sheetIndex, row, column });
    if (active.current) setPage(response);
  }
  const generate = (mode: GenerateReportCommand["mode"]) =>
    void work.run(async () => {
      setRun(null);
      setPage(null);
      publishing.setAcknowledgeWarnings(false);
      const request = { templateId, versionId, reportingDate: date, timezone, mode };
      const result = await adapter.generate(request);
      if (runMismatch(result, request)) throw Error(reportBuilderText("report-builder.runMismatch"));
      if (!active.current) return;
      setRun(result);
      if (runHasReadableArtifact(result)) await loadPage(result, 0, 1, 1);
    });
  const navigate = (sheetIndex: number, row: number, column: number) =>
    void work.run(async () => {
      if (!run) return;
      setPage(null);
      await loadPage(run, sheetIndex, row, column);
    });
  const resetRun = () => {
    setRun(null);
    setPage(null);
  };
  const changeDate = (value: string) => {
    setDate(value);
    resetRun();
  };
  const changeTimezone = (value: string) => {
    setTimezone(value);
    resetRun();
  };
  const download = createVerifiedDownload(adapter, run, work);
  return { date, timezone, run, page, work, generate, navigate, download, changeDate, changeTimezone, ...publishing };
}
