import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  REPORT_OUTPUT_LIMITS as L,
  type GenerateReportCommand,
  type ReportGenerationResult,
  type ReportPreviewPage,
  type ReportPreviewPageCommand,
} from "@shared/reportBuilder/generationCommands";
import { columnLabel } from "./EditorGrid";
import { OriginalComparisonPanel } from "./OriginalComparisonPanel";
import type { BaselineComparisonCommand, BaselineComparisonResult } from "@shared/reportBuilder/baselineCommands";
import { ReportDeliveryPanel, type ReportDeliveryUiAdapter } from "./ReportDeliveryPanel";
import { downloadBlob } from "@/lib/downloadBlob";
import { confirmAction } from "@/components/ConfirmHost";
export interface ReportPreviewAdapter {
  generate(command: GenerateReportCommand): Promise<ReportGenerationResult>;
  readPage(command: ReportPreviewPageCommand): Promise<ReportPreviewPage>;
  download(input: { runId: string }): Promise<{ blob: Blob; sha256: string; filename: string }>;
  compareOriginal?(input: BaselineComparisonCommand, file: File): Promise<BaselineComparisonResult>;
  publish?(input: {
    templateId: string;
    expectedLatestVersionId: string;
    previewRunId: string;
    acknowledgeWarnings: boolean;
  }): Promise<{ id: string; state: string }>;
}
interface Props {
  templateId: string;
  versionId: string;
  adapter: ReportPreviewAdapter;
  disabled: boolean;
  published?: boolean;
  deliveryAdapter?: ReportDeliveryUiAdapter;
  canPublish?: boolean;
  onPublished?: () => void;
}
export function ReportPreviewPanel({
  templateId,
  versionId,
  adapter,
  disabled,
  published,
  deliveryAdapter,
  canPublish,
  onPublished,
}: Props) {
  const [date, setDate] = useState(""),
    [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [run, setRun] = useState<ReportGenerationResult | null>(null),
    [page, setPage] = useState<ReportPreviewPage | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false),
    [publishedHere, setPublishedHere] = useState(false);
  const active = useRef(true),
    locked = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const perform = async (work: () => Promise<void>) => {
    if (disabled || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch {
      if (active.current) setError("Report request failed or access is no longer available.");
    } finally {
      locked.current = false;
      if (active.current) setBusy(false);
    }
  };
  async function loadPage(result: ReportGenerationResult, sheetIndex: number, row: number, column: number) {
    const response = await adapter.readPage({ runId: result.runId, sheetIndex, row, column });
    if (
      response.runId !== result.runId ||
      response.artifactSha256 !== result.artifactSha256 ||
      response.sheetIndex !== sheetIndex ||
      response.row !== row ||
      response.column !== column ||
      response.sheetNames.length < 1 ||
      response.sheetNames.length > 32 ||
      response.cells.length > L.previewRows * L.previewColumns
    )
      throw Error("Preview mismatch");
    if (active.current) setPage(response);
  }
  const generate = (mode: GenerateReportCommand["mode"]) =>
    void perform(async () => {
      setRun(null);
      setPage(null);
      setAcknowledgeWarnings(false);
      const result = await adapter.generate({ templateId, versionId, reportingDate: date, timezone, mode });
      if (
        result.templateId !== templateId ||
        result.versionId !== versionId ||
        result.mode !== mode ||
        result.reportingDate !== date ||
        result.timezone !== timezone
      )
        throw Error("Run mismatch");
      if (!active.current) return;
      setRun(result);
      if (result.artifactSha256 && (result.previewReady || result.state === "validated"))
        await loadPage(result, 0, 1, 1);
    });
  const publish = () =>
    void perform(async () => {
      if (
        !run?.quality ||
        !run.previewReady ||
        !adapter.publish ||
        !canPublish ||
        published ||
        publishedHere ||
        (run.quality.warningCount > 0 && !acknowledgeWarnings)
      )
        return;
      if (
        !(await confirmAction({
          title: "Publish this exact saved draft version?",
          description: "Future reports are validated again.",
        }))
      )
        return;
      const response = await adapter.publish({
        templateId,
        expectedLatestVersionId: versionId,
        previewRunId: run.runId,
        acknowledgeWarnings,
      });
      if (response.id !== versionId || response.state !== "published") throw Error("Publication response mismatch");
      if (active.current) {
        setPublishedHere(true);
        onPublished?.();
      }
    });
  const navigate = (sheetIndex: number, row: number, column: number) =>
    void perform(async () => {
      if (!run) return;
      setPage(null);
      await loadPage(run, sheetIndex, row, column);
    });
  const download = () =>
    void perform(async () => {
      if (!run?.artifactSha256) return;
      const result = await adapter.download({ runId: run.runId });
      if (result.sha256 !== run.artifactSha256 || result.blob.size < 1 || result.blob.size > L.bytes)
        throw Error("Download mismatch");
      // Verify the actual received bytes, not just the response metadata.
      const digest = await crypto.subtle.digest("SHA-256", await result.blob.arrayBuffer());
      const hex = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
      if (hex !== run.artifactSha256) throw Error("Download integrity failure");
      if (!active.current) return;
      downloadBlob(
        result.blob,
        /^report-\d{4}-\d{2}-\d{2}\.xlsx$/.test(result.filename) ? result.filename : "report.xlsx"
      );
    });
  const rowEnd = page ? Math.min(page.row + L.previewRows - 1, Math.max(page.lastRow, page.row)) : 0;
  const colEnd = page ? Math.min(page.column + L.previewColumns - 1, Math.max(page.lastColumn, page.column)) : 0;
  const cells = new Map(page?.cells.map((c) => [c.row + ":" + c.column, c]) ?? []);
  return (
    <section className="space-y-3 rounded border p-3" aria-label="Report preview and download">
      <h3 className="font-medium">Preview and generate Excel</h3>
      <p className="text-sm text-muted-foreground">
        Uses the saved version only. Preview files are not approved for delivery. The grid shows stored cell values, not
        Excel's formatted display (dates may be serial numbers).
      </p>
      {disabled && <p className="text-sm">Save your edits before generating a preview.</p>}
      <fieldset disabled={disabled || busy} className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <label>
            Reporting date
            <Input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setRun(null);
                setPage(null);
              }}
            />
          </label>
          <label>
            Time zone
            <Input
              value={timezone}
              maxLength={100}
              onChange={(e) => {
                setTimezone(e.target.value);
                setRun(null);
                setPage(null);
              }}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={!date || !timezone.trim()} onClick={() => generate("preview")}>
            Generate preview
          </Button>
          {(published || publishedHere) && (
            <Button
              type="button"
              variant="outline"
              disabled={!date || !timezone.trim()}
              onClick={() => generate("manual")}
            >
              Generate validated report
            </Button>
          )}
          {run?.artifactSha256 && (run.previewReady || run.state === "validated") && (
            <Button type="button" variant="outline" onClick={download}>
              Download same XLSX
            </Button>
          )}
        </div>
        {run && (
          <div className="space-y-2 text-sm">
            <p role="status">
              {run.previewReady
                ? "Preview only — not approved for delivery"
                : run.state === "validated"
                  ? "Validated report"
                  : run.state === "blocked"
                    ? "Generation blocked"
                    : "Generation failed"}
            </p>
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
            {canPublish && adapter.publish && run.previewReady && run.quality && !published && !publishedHere && (
              <div className="space-y-2 rounded border p-2">
                {run.quality.warningCount > 0 && (
                  <label className="block">
                    <input
                      type="checkbox"
                      checked={acknowledgeWarnings}
                      onChange={(e) => setAcknowledgeWarnings(e.target.checked)}
                    />{" "}
                    I reviewed the validation warnings for this draft.
                  </label>
                )}
                <Button type="button" disabled={run.quality.warningCount > 0 && !acknowledgeWarnings} onClick={publish}>
                  Publish validated draft
                </Button>
              </div>
            )}
            {publishedHere && <p role="status">Draft published.</p>}
          </div>
        )}
        {page && (
          <div className="space-y-2">
            <label>
              Worksheet
              <select
                className="block w-full rounded border bg-background p-2"
                value={page.sheetIndex}
                onChange={(e) => navigate(Number(e.target.value), 1, 1)}
              >
                {page.sheetNames.map((s, i) => (
                  <option key={i} value={i}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={page.row === 1}
                onClick={() => navigate(page.sheetIndex, Math.max(1, page.row - L.previewRows), page.column)}
              >
                Previous rows
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={rowEnd >= page.lastRow}
                onClick={() => navigate(page.sheetIndex, page.row + L.previewRows, page.column)}
              >
                Next rows
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={page.column === 1}
                onClick={() => navigate(page.sheetIndex, page.row, Math.max(1, page.column - L.previewColumns))}
              >
                Previous columns
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={colEnd >= page.lastColumn}
                onClick={() => navigate(page.sheetIndex, page.row, page.column + L.previewColumns)}
              >
                Next columns
              </Button>
            </div>
            <div className="overflow-auto rounded border">
              <table className="border-collapse text-xs">
                <caption className="sr-only">Generated workbook cell values</caption>
                <thead>
                  <tr>
                    <th className="border bg-muted p-2">Row</th>
                    {Array.from({ length: colEnd - page.column + 1 }, (_, i) => page.column + i).map((c) => (
                      <th className="border bg-muted p-2" key={c}>
                        {columnLabel(c)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: rowEnd - page.row + 1 }, (_, i) => page.row + i).map((r) => (
                    <tr key={r}>
                      <th scope="row" className="border bg-muted p-2">
                        {r}
                      </th>
                      {Array.from({ length: colEnd - page.column + 1 }, (_, i) => page.column + i).map((c) => {
                        const cell = cells.get(r + ":" + c);
                        return (
                          <td className="min-w-24 max-w-72 break-words border p-2" key={c}>
                            {cell?.value == null ? "" : String(cell.value)}
                            {cell?.truncated ? "…" : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </fieldset>
      {adapter.compareOriginal && run?.artifactSha256 && run.quality && (
        <OriginalComparisonPanel
          key={run.runId}
          run={run}
          compare={adapter.compareOriginal}
          disabled={disabled || busy}
        />
      )}
      {deliveryAdapter && run?.mode === "manual" && run.state === "validated" && run.artifactSha256 && (
        <ReportDeliveryPanel
          key={run.runId}
          adapter={deliveryAdapter}
          target={{ kind: "manual", runId: run.runId }}
          disabled={disabled || busy}
        />
      )}
      {busy && <p role="status">Processing report…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
