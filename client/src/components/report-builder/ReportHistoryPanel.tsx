import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type ReportHistoryItem,
  type ReportHistoryDetail,
  listReportHistorySchema,
} from "@shared/reportBuilder/archiveCommands";
import type { z } from "zod";
import { saveVerifiedReport, usePanelWork, verifyDownloadedReport, type DownloadedReport } from "./reportPanelWork";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderText, reportBuilderCatalog } from "@/i18n/catalog/report-builder";
type Query = z.output<typeof listReportHistorySchema>;
export interface ReportHistoryAdapter {
  list(input: Query): Promise<{ items: ReportHistoryItem[]; next: Query["after"] | null }>;
  detail(input: { runId: string }): Promise<ReportHistoryDetail>;
  download(input: { runId: string }): Promise<DownloadedReport>;
}
type HistoryFilter = Pick<Query, "templateId" | "mode" | "state">;
const RUN_STATES = ["queued", "running", "validated", "blocked", "failed"] as const;
function parseRunMode(v: string): Query["mode"] {
  return v === "preview" || v === "manual" || v === "scheduled" ? v : undefined;
}
function parseRunState(v: string): Query["state"] {
  return v === "queued" || v === "running" || v === "validated" || v === "blocked" || v === "failed" ? v : undefined;
}
function rowOutsideFilter(r: ReportHistoryItem, { templateId, mode, state }: HistoryFilter) {
  return (templateId && r.templateId !== templateId) || (mode && r.mode !== mode) || (state && r.state !== state);
}
function historyPageMismatch(items: ReportHistoryItem[], filter: HistoryFilter) {
  return items.length > 50 || items.some((r) => rowOutsideFilter(r, filter));
}
function historyDetailMismatch(result: ReportHistoryDetail, row: ReportHistoryItem) {
  return (
    result.id !== row.id ||
    result.templateId !== row.templateId ||
    result.versionId !== row.versionId ||
    result.issues.length > 1024
  );
}
function HistoryRow({
  row,
  onInspect,
  onDownload,
}: {
  row: ReportHistoryItem;
  onInspect: () => void;
  onDownload: () => void;
}) {
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  return (
    <div className="space-y-1 rounded border p-2 text-sm">
      <p className="font-medium">
        {row.reportingDate ?? t("report-builder.unknownReportingDate")} · {row.mode} · {row.state}
      </p>
      <p>{tNode("report-builder.created", { createdAt: row.createdAt })}</p>
      <p className="break-all text-xs">{tNode("report-builder.version", { versionId: row.versionId })}</p>
      <p>
        {tNode("report-builder.file", {
          state: row.artifact?.state ?? t("report-builder.noAccessibleArtifact"),
          value: row.artifact?.expiresAt
            ? reportBuilderText("report-builder.expiresExpiresat", { expiresAt: row.artifact.expiresAt })
            : "",
        })}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onInspect}>
        {t("report-builder.viewDetails")}
      </Button>{" "}
      {row.artifact?.state === "available" && (
        <Button type="button" size="sm" variant="outline" onClick={onDownload}>
          {t("report-builder.downloadOriginalXlsx")}
        </Button>
      )}
    </div>
  );
}
function HistoryDetailView({ detail }: { detail: ReportHistoryDetail }) {
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  return (
    <div className="space-y-2 border-t pt-2 text-sm">
      <h4 className="font-medium">{tNode("report-builder.runDetails", { reportingDate: detail.reportingDate })}</h4>
      <p className="break-all text-xs">{tNode("report-builder.run", { id: detail.id })}</p>
      {detail.artifact && (
        <p className="break-all text-xs">{tNode("report-builder.sha256", { sha256: detail.artifact.sha256 })}</p>
      )}
      <p>{tNode("report-builder.finished", { finishedAt: detail.finishedAt ?? t("report-builder.notFinished") })}</p>
      {detail.issues.map((i, index) => (
        <p key={index}>
          {i.severity}: {i.code}
          {i.worksheetKey ? " · " + i.worksheetKey : ""}
        </p>
      ))}
      <h4 className="font-medium">{t("report-builder.deliveryCounts")}</h4>
      {Object.entries(detail.deliveryCounts).map(([key, count]) => (
        <p key={key}>
          {key}: {count}
        </p>
      ))}
      {!Object.keys(detail.deliveryCounts).length && <p>{t("report-builder.noDeliveryRecords")}</p>}
    </div>
  );
}
function HistoryFilters({
  mode,
  state,
  onMode,
  onState,
}: {
  mode: Query["mode"];
  state: Query["state"];
  onMode: (v: Query["mode"]) => void;
  onState: (v: Query["state"]) => void;
}) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label>
        {t("report-builder.runType")}
        <select
          className="block w-full rounded border bg-background p-2"
          value={mode ?? ""}
          onChange={(e) => onMode(parseRunMode(e.target.value))}
        >
          <option value="">{t("report-builder.allTypes")}</option>
          <option value="preview">{t("report-builder.preview")}</option>
          <option value="manual">{t("report-builder.manual")}</option>
          <option value="scheduled">{t("report-builder.scheduled")}</option>
        </select>
      </label>
      <label>
        {t("report-builder.runState")}
        <select
          className="block w-full rounded border bg-background p-2"
          value={state ?? ""}
          onChange={(e) => onState(parseRunState(e.target.value))}
        >
          <option value="">{t("report-builder.allStates")}</option>
          {RUN_STATES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
function useHistoryActions(templateId: string | undefined, adapter: ReportHistoryAdapter, disabled: boolean) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [mode, setMode] = useState<Query["mode"]>(),
    [state, setState] = useState<Query["state"]>();
  const [rows, setRows] = useState<ReportHistoryItem[]>([]),
    [next, setNext] = useState<Query["after"] | null>(null);
  const [detail, setDetail] = useState<ReportHistoryDetail | null>(null);
  const [loaded, setLoaded] = useState(false);
  const work = usePanelWork(disabled, t("report-builder.historyOrFileUnavailable"));
  const { alive } = work;
  function reset() {
    setRows([]);
    setNext(null);
    setDetail(null);
    setLoaded(false);
  }
  function refresh(after?: Query["after"]) {
    void work.run(async () => {
      setDetail(null);
      const result = await adapter.list(listReportHistorySchema.parse({ templateId, mode, state, after, limit: 50 }));
      if (historyPageMismatch(result.items, { templateId, mode, state }))
        throw Error(t("report-builder.historyResponseMismatch"));
      if (alive.current) {
        setRows(result.items);
        setNext(result.next ?? null);
        setLoaded(true);
      }
    });
  }
  function inspect(row: ReportHistoryItem) {
    void work.run(async () => {
      setDetail(null);
      const result = await adapter.detail({ runId: row.id });
      if (historyDetailMismatch(result, row)) throw Error(t("report-builder.historyDetailMismatch"));
      if (alive.current) setDetail(result);
    });
  }
  function download(row: ReportHistoryItem) {
    void work.run(async () => {
      if (row.artifact?.state !== "available") return;
      const result = await adapter.download({ runId: row.id });
      await verifyDownloadedReport(result, {
        sha256: row.artifact.sha256,
        sizeBytes: row.artifact.sizeBytes,
        mismatch: t("report-builder.archiveFileMismatch"),
        integrityFailure: t("report-builder.archiveIntegrityFailure"),
      });
      if (!alive.current) return;
      saveVerifiedReport(result);
    });
  }
  const changeMode = (v: Query["mode"]) => {
    setMode(v);
    reset();
  };
  const changeState = (v: Query["state"]) => {
    setState(v);
    reset();
  };
  return { mode, state, rows, next, detail, loaded, work, refresh, inspect, download, changeMode, changeState };
}
export function ReportHistoryPanel({
  templateId,
  adapter,
  disabled,
}: {
  templateId?: string;
  adapter: ReportHistoryAdapter;
  disabled: boolean;
}) {
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  const h = useHistoryActions(templateId, adapter, disabled);
  const { busy, error } = h.work;
  const { next, rows, detail } = h;
  return (
    <section aria-label={t("report-builder.reportHistoryArchive")} className="space-y-3 rounded border p-3">
      <h3 className="font-medium">{t("report-builder.reportHistoryArchive")}</h3>
      <p className="text-sm text-muted-foreground">{t("report-builder.runDeliveryMetadata")}</p>
      <fieldset disabled={disabled || busy} className="space-y-2">
        <HistoryFilters mode={h.mode} state={h.state} onMode={h.changeMode} onState={h.changeState} />
        <Button type="button" variant="outline" onClick={() => h.refresh()}>
          {t("report-builder.refreshHistory")}
        </Button>
        {next && (
          <Button type="button" variant="outline" onClick={() => h.refresh(next)}>
            {t("report-builder.nextPage")}
          </Button>
        )}
        {h.loaded && !rows.length && (
          <p className="text-sm">
            {tNode("report-builder.noAuthorizedRunsPage", {
              value: next ? ` ${t("report-builder.morePagesAvailable")}` : "",
            })}
          </p>
        )}
        {rows.map((row) => (
          <HistoryRow key={row.id} row={row} onInspect={() => h.inspect(row)} onDownload={() => h.download(row)} />
        ))}
        {detail && <HistoryDetailView detail={detail} />}
      </fieldset>
      {busy && <p role="status">{t("report-builder.loadingHistory")}</p>}
      {error && (
        <ErrorText role="alert" className="text-destructive">
          {error}
        </ErrorText>
      )}
    </section>
  );
}
