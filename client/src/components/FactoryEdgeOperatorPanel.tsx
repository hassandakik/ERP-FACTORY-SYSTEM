import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequestPrivileged } from "@/lib/queryClient";
import { FactoryEdgeOperatorConfirmDialog, operatorErrorCode } from "@/components/FactoryEdgeOperatorConfirmDialog";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { parseEdgeOperatorStatus, type EdgeOperatorStatus } from "@/lib/offline/edgeOperatorStatus";
import { DataTable } from "@/components/ui/data-table";
import type { DataTableColumn } from "@/components/ui/data-table-model";

const REFRESH_MS = 15_000;

/**
 * Phase 10 read-only operator view on the factory LAN server: pending,
 * staged, applied and operator-rejected events per stream, relay pause state
 * and whether handover back to the cloud is safe. It renders nothing on the
 * cloud, for non-Admin/Owner users or when the report is unavailable. Pause
 * and resume need the user's password and a reason (plan batch 1); conflict
 * decisions are made on the cloud operator console (FactoryEdgeConflictsPanel).
 */
export function FactoryEdgeOperatorPanel() {
  const company = useOptionalCompany();
  const selected = company?.selectedCompany;
  // Never keep site-wide evidence or an open control dialog across company/role changes.
  if (
    !selected ||
    company?.isLoading ||
    company?.isSyncingCompany ||
    company?.isCheckingCompanySession ||
    company?.error
  )
    return null;
  return <ScopedFactoryEdgeOperatorPanel key={JSON.stringify([selected.id, selected.role, selected.posViewOnly])} />;
}

function ScopedFactoryEdgeOperatorPanel() {
  const [status, setStatus] = useState<EdgeOperatorStatus | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const language = useOptionalApplicationLanguage();
  const t = language?.t ?? ((key: keyof typeof applicationEnglishTranslations) => applicationEnglishTranslations[key]);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;
    const load = async () => {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const res = await fetch("/api/edge/operator/status", {
          credentials: "include",
          cache: "no-store",
          signal: request.signal,
        });
        if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) {
          if (active && !request.signal.aborted) setStatus(null);
          return;
        }
        const parsed = parseEdgeOperatorStatus(await res.json());
        if (active && !request.signal.aborted) setStatus(parsed);
      } catch {
        if (active && !request.signal.aborted) setStatus(null);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
      controller?.abort();
    };
  }, [reloadKey]);

  if (!status) return null;

  const action = status.relayPaused ? "resume" : "pause";
  const control = loadControl(setBusy, setError, action, setConfirming, reload);

  return (
    <section
      data-testid="factory-edge-operator-panel"
      aria-labelledby="factory-edge-operator-title"
      className="rounded-md border p-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="factory-edge-operator-title" className="text-sm font-semibold">
          {t("edge.operator.title")}
        </h3>
        <span
          role="status"
          data-testid="factory-edge-handover-state"
          className={
            status.handoverReady
              ? "rounded bg-success-soft px-2 py-0.5 text-xs font-medium text-success-soft-foreground"
              : "rounded bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning-soft-foreground"
          }
        >
          {status.handoverReady ? t("edge.operator.handoverReady") : t("edge.operator.handoverBlocked")}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground" data-testid="factory-edge-relay-state">
          {status.relayPaused ? t("edge.operator.relayPaused") : t("edge.operator.relayRunning")}
          {status.relayPaused && status.pausedBy ? ` · ${status.pausedBy}` : ""}
          {status.relayPaused && status.pausedReason ? ` · ${status.pausedReason}` : ""}
        </p>
        <Button size="sm" variant="outline" onClick={() => setConfirming(true)} data-testid="button-edge-relay-toggle">
          {status.relayPaused ? t("edge.operator.resume") : t("edge.operator.pause")}
        </Button>
      </div>
      <p className="text-xs">
        {t("edge.operator.pendingTotal")}:{" "}
        <strong data-testid="factory-edge-pending-total">{status.pendingTotal}</strong>
      </p>
      <EdgeStreamsTable streams={status.streams} t={t} />
      <p className="text-[11px] text-muted-foreground">{t("edge.operator.changesViaTools")}</p>
      <FactoryEdgeOperatorConfirmDialog
        open={confirming}
        title={status.relayPaused ? t("edge.operator.resume") : t("edge.operator.pause")}
        description={t("edge.operator.changesViaTools")}
        pending={busy}
        error={error}
        onCancel={() => {
          setConfirming(false);
          setError(null);
        }}
        onConfirm={(input) => void control(input)}
      />
    </section>
  );
}

type EdgeStream = EdgeOperatorStatus["streams"][number];
type StreamCount = (stream: EdgeStream) => number;

/** Pending, staged, applied and rejected events of each stream. */
function EdgeStreamsTable({
  streams,
  t,
}: {
  streams: readonly EdgeStream[];
  t: (key: keyof typeof applicationEnglishTranslations) => string;
}) {
  // A stream that is not installed says so across its number columns.
  const count = (id: string, header: string, value: StreamCount): DataTableColumn<EdgeStream> => ({
    id,
    header,
    rowSpan: (stream) => (stream.installed ? 1 : 0),
    cell: (stream) => value(stream),
  });
  return (
    <DataTable
      rows={streams}
      rowKey={(stream) => stream.stream}
      rowProps={(stream) => ({ "data-testid": `factory-edge-stream-${stream.stream}` })}
      mobileLayout="scroll"
      density="compact"
      className="w-full text-xs"
      columns={[
        { id: "stream", header: t("edge.operator.stream"), className: "font-mono", cell: (stream) => stream.stream },
        {
          id: "pending",
          header: t("edge.operator.pending"),
          cellProps: (stream) => (stream.installed ? {} : { colSpan: 4 }),
          className: (stream) => (stream.installed ? undefined : "text-muted-foreground"),
          cell: (stream) => (stream.installed ? stream.pending : t("edge.operator.notInstalled")),
        },
        count("staged", t("edge.operator.stagedNotApplied"), (stream) => stream.stagedNotApplied),
        count("applied", t("edge.operator.applied"), (stream) => stream.applied),
        count("rejected", t("edge.operator.rejected"), (stream) => stream.rejectedByOperator),
      ]}
    />
  );
}

function loadControl(
  setBusy: React.Dispatch<React.SetStateAction<boolean>>,
  setError: React.Dispatch<React.SetStateAction<string | null>>,
  action: "resume" | "pause",
  setConfirming: React.Dispatch<React.SetStateAction<boolean>>,
  reload: () => void
) {
  return async ({ reason, password }: { reason: string; password: string }) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequestPrivileged("POST", "/api/edge/operator/sync-control", { action, reason, password });
      setConfirming(false);
      reload();
    } catch (failure) {
      setError(operatorErrorCode(failure));
    } finally {
      setBusy(false);
    }
  };
}
