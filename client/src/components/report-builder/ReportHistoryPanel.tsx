import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type ReportHistoryItem,
  type ReportHistoryDetail,
  listReportHistorySchema,
} from "@shared/reportBuilder/archiveCommands";
import type { z } from "zod";
import { saveVerifiedReport, usePanelWork, verifyDownloadedReport, type DownloadedReport } from "./reportPanelWork";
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
  return (
    <div className="space-y-1 rounded border p-2 text-sm">
      <p className="font-medium">
        {row.reportingDate ?? "Unknown reporting date"} · {row.mode} · {row.state}
      </p>
      <p>Created: {row.createdAt}</p>
      <p className="break-all text-xs">Version: {row.versionId}</p>
      <p>
        File: {row.artifact?.state ?? "No accessible artifact"}
        {row.artifact?.expiresAt ? " · expires " + row.artifact.expiresAt : ""}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onInspect}>
        View details
      </Button>{" "}
      {row.artifact?.state === "available" && (
        <Button type="button" size="sm" variant="outline" onClick={onDownload}>
          Download original XLSX
        </Button>
      )}
    </div>
  );
}
function HistoryDetailView({ detail }: { detail: ReportHistoryDetail }) {
  return (
    <div className="space-y-2 border-t pt-2 text-sm">
      <h4 className="font-medium">Run details — {detail.reportingDate}</h4>
      <p className="break-all text-xs">Run: {detail.id}</p>
      {detail.artifact && <p className="break-all text-xs">SHA-256: {detail.artifact.sha256}</p>}
      <p>Finished: {detail.finishedAt ?? "Not finished"}</p>
      {detail.issues.map((i, index) => (
        <p key={index}>
          {i.severity}: {i.code}
          {i.worksheetKey ? " · " + i.worksheetKey : ""}
        </p>
      ))}
      <h4 className="font-medium">Delivery counts</h4>
      {Object.entries(detail.deliveryCounts).map(([key, count]) => (
        <p key={key}>
          {key}: {count}
        </p>
      ))}
      {!Object.keys(detail.deliveryCounts).length && <p>No delivery records.</p>}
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
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label>
        Run type
        <select
          className="block w-full rounded border bg-background p-2"
          value={mode ?? ""}
          onChange={(e) => onMode(parseRunMode(e.target.value))}
        >
          <option value="">All types</option>
          <option value="preview">Preview</option>
          <option value="manual">Manual</option>
          <option value="scheduled">Scheduled</option>
        </select>
      </label>
      <label>
        Run state
        <select
          className="block w-full rounded border bg-background p-2"
          value={state ?? ""}
          onChange={(e) => onState(parseRunState(e.target.value))}
        >
          <option value="">All states</option>
          {RUN_STATES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
function useHistoryActions(templateId: string | undefined, adapter: ReportHistoryAdapter, disabled: boolean) {
  const [mode, setMode] = useState<Query["mode"]>(),
    [state, setState] = useState<Query["state"]>();
  const [rows, setRows] = useState<ReportHistoryItem[]>([]),
    [next, setNext] = useState<Query["after"] | null>(null);
  const [detail, setDetail] = useState<ReportHistoryDetail | null>(null);
  const [loaded, setLoaded] = useState(false);
  const work = usePanelWork(disabled, "History or file unavailable. Refresh and check current permissions.");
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
      if (historyPageMismatch(result.items, { templateId, mode, state })) throw Error("History response mismatch");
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
      if (historyDetailMismatch(result, row)) throw Error("History detail mismatch");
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
        mismatch: "Archive file mismatch",
        integrityFailure: "Archive integrity failure",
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
  const h = useHistoryActions(templateId, adapter, disabled);
  const { busy, error } = h.work;
  const { next, rows, detail } = h;
  return (
    <section aria-label="Report history and archive" className="space-y-3 rounded border p-3">
      <h3 className="font-medium">Report history and archive</h3>
      <p className="text-sm text-muted-foreground">
        Run and delivery metadata remain after file expiry. Available files are downloaded without recalculating data.
        Every request is reauthorized by the server.
      </p>
      <fieldset disabled={disabled || busy} className="space-y-2">
        <HistoryFilters mode={h.mode} state={h.state} onMode={h.changeMode} onState={h.changeState} />
        <Button type="button" variant="outline" onClick={() => h.refresh()}>
          Refresh history
        </Button>
        {next && (
          <Button type="button" variant="outline" onClick={() => h.refresh(next)}>
            Next page
          </Button>
        )}
        {h.loaded && !rows.length && (
          <p className="text-sm">No authorized runs on this page.{next ? " More pages are available." : ""}</p>
        )}
        {rows.map((row) => (
          <HistoryRow key={row.id} row={row} onInspect={() => h.inspect(row)} onDownload={() => h.download(row)} />
        ))}
        {detail && <HistoryDetailView detail={detail} />}
      </fieldset>
      {busy && <p role="status">Loading history…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
