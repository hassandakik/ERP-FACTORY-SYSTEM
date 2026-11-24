import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";
import {
  type ReportHistoryItem,
  type ReportHistoryDetail,
  listReportHistorySchema,
} from "@shared/reportBuilder/archiveCommands";
import type { z } from "zod";
import { downloadBlob } from "@/lib/downloadBlob";
type Query = z.output<typeof listReportHistorySchema>;
export interface ReportHistoryAdapter {
  list(input: Query): Promise<{ items: ReportHistoryItem[]; next: Query["after"] | null }>;
  detail(input: { runId: string }): Promise<ReportHistoryDetail>;
  download(input: { runId: string }): Promise<{ blob: Blob; sha256: string; filename: string }>;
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
  const [mode, setMode] = useState<Query["mode"]>(),
    [state, setState] = useState<Query["state"]>();
  const [rows, setRows] = useState<ReportHistoryItem[]>([]),
    [next, setNext] = useState<Query["after"] | null>(null);
  const [detail, setDetail] = useState<ReportHistoryDetail | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [loaded, setLoaded] = useState(false);
  const locked = useRef(false),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function work(fn: () => Promise<void>) {
    if (disabled || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch {
      if (alive.current) setError("History or file unavailable. Refresh and check current permissions.");
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function reset() {
    setRows([]);
    setNext(null);
    setDetail(null);
    setLoaded(false);
  }
  function refresh(after?: Query["after"]) {
    void work(async () => {
      setDetail(null);
      const result = await adapter.list(listReportHistorySchema.parse({ templateId, mode, state, after, limit: 50 }));
      if (
        result.items.length > 50 ||
        result.items.some(
          (r) =>
            (templateId && r.templateId !== templateId) || (mode && r.mode !== mode) || (state && r.state !== state)
        )
      )
        throw Error("History response mismatch");
      if (alive.current) {
        setRows(result.items);
        setNext(result.next ?? null);
        setLoaded(true);
      }
    });
  }
  function inspect(row: ReportHistoryItem) {
    void work(async () => {
      setDetail(null);
      const result = await adapter.detail({ runId: row.id });
      if (
        result.id !== row.id ||
        result.templateId !== row.templateId ||
        result.versionId !== row.versionId ||
        result.issues.length > 1024
      )
        throw Error("History detail mismatch");
      if (alive.current) setDetail(result);
    });
  }
  function download(row: ReportHistoryItem) {
    void work(async () => {
      if (row.artifact?.state !== "available") return;
      const result = await adapter.download({ runId: row.id });
      if (
        result.sha256 !== row.artifact.sha256 ||
        result.blob.size !== row.artifact.sizeBytes ||
        result.blob.size < 1 ||
        result.blob.size > REPORT_OUTPUT_LIMITS.bytes
      )
        throw Error("Archive file mismatch");
      const digest = await crypto.subtle.digest("SHA-256", await result.blob.arrayBuffer());
      const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
      if (hex !== row.artifact.sha256) throw Error("Archive integrity failure");
      if (!alive.current) return;
      downloadBlob(
        result.blob,
        /^report-\d{4}-\d{2}-\d{2}\.xlsx$/.test(result.filename) ? result.filename : "report.xlsx"
      );
    });
  }
  return (
    <section aria-label="Report history and archive" className="space-y-3 rounded border p-3">
      <h3 className="font-medium">Report history and archive</h3>
      <p className="text-sm text-muted-foreground">
        Run and delivery metadata remain after file expiry. Available files are downloaded without recalculating data.
        Every request is reauthorized by the server.
      </p>
      <fieldset disabled={disabled || busy} className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <label>
            Run type
            <select
              className="block w-full rounded border bg-background p-2"
              value={mode ?? ""}
              onChange={(e) => {
                const v = e.target.value;
                setMode(v === "preview" || v === "manual" || v === "scheduled" ? v : undefined);
                reset();
              }}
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
              onChange={(e) => {
                const v = e.target.value;
                setState(
                  v === "queued" || v === "running" || v === "validated" || v === "blocked" || v === "failed"
                    ? v
                    : undefined
                );
                reset();
              }}
            >
              <option value="">All states</option>
              {["queued", "running", "validated", "blocked", "failed"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        <Button type="button" variant="outline" onClick={() => refresh()}>
          Refresh history
        </Button>
        {next && (
          <Button type="button" variant="outline" onClick={() => refresh(next)}>
            Next page
          </Button>
        )}
        {loaded && !rows.length && (
          <p className="text-sm">No authorized runs on this page.{next ? " More pages are available." : ""}</p>
        )}
        {rows.map((row) => (
          <div key={row.id} className="space-y-1 rounded border p-2 text-sm">
            <p className="font-medium">
              {row.reportingDate ?? "Unknown reporting date"} · {row.mode} · {row.state}
            </p>
            <p>Created: {row.createdAt}</p>
            <p className="break-all text-xs">Version: {row.versionId}</p>
            <p>
              File: {row.artifact?.state ?? "No accessible artifact"}
              {row.artifact?.expiresAt ? " · expires " + row.artifact.expiresAt : ""}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => inspect(row)}>
              View details
            </Button>{" "}
            {row.artifact?.state === "available" && (
              <Button type="button" size="sm" variant="outline" onClick={() => download(row)}>
                Download original XLSX
              </Button>
            )}
          </div>
        ))}
        {detail && (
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
        )}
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
