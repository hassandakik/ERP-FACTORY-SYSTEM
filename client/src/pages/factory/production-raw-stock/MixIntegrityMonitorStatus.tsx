// Extracted from ./MixIntegrityAuditResults.tsx
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import { Loader2, ShieldCheck } from "lucide-react";
import type { MixPhase7MonitorStatus } from "@/pages/factory/production-raw-stock/useMixIntegrityAuditState";
import { voidAsync } from "@/lib/voidAsync";

export function MixIntegrityMonitorStatus({
  handleRefreshMonitor,
  isRefreshingMonitor,
  monitorRefreshError,
  phase7Monitor,
}: {
  handleRefreshMonitor: () => Promise<void>;
  isRefreshingMonitor: boolean;
  monitorRefreshError: string | null;
  phase7Monitor: MixPhase7MonitorStatus | null;
}) {
  return (
    <div
      className="mb-4 space-y-3 rounded-xl border border-border/70 bg-muted/20 p-4"
      data-testid="mix-phase7-monitor-status"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Phase 7 · Automatic Mix Integrity Monitoring</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={voidAsync(handleRefreshMonitor)}
          disabled={isRefreshingMonitor}
          data-testid="button-refresh-mix-integrity-status"
        >
          {isRefreshingMonitor ? (
            <Loader2 className="me-2 h-4 w-4 animate-spin" />
          ) : (
            <ShieldCheck className="me-2 h-4 w-4" />
          )}
          Refresh Status
        </Button>
      </div>
      {monitorRefreshError && <p className="text-xs text-destructive">{monitorRefreshError}</p>}
      {!phase7Monitor ? (
        <p className="text-xs text-muted-foreground">Checking the last completed scheduled scan…</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {phase7Monitor.monitoringEnabled
              ? "Daily 01:35 UTC (server scheduler enabled)"
              : "Automatic checking disabled in server settings"}
            .{" "}
            {phase7Monitor.initialized
              ? "Last successful check: " + new Date(phase7Monitor.lastSuccessAt ?? 0).toLocaleString()
              : "Awaiting the first successful scan to establish a historical baseline."}
          </p>
          {phase7Monitor.stale && (
            <p role="alert" className="text-xs font-semibold text-destructive">
              Last successful scan is over 48 hours old. Monitoring findings may be outdated; review Factory Alerts and
              server logs.
              <ErrorHelpButton />
            </p>
          )}
          {phase7Monitor.summary && (
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div>
                <p className="text-xs text-muted-foreground">Critical findings</p>
                <p className="font-mono font-bold">{phase7Monitor.summary.critical}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Warnings</p>
                <p className="font-mono font-bold">{phase7Monitor.summary.warning}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Evidence reviews</p>
                <p className="font-mono font-bold">{phase7Monitor.summary.review}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Unread monitor alerts</p>
                <p className="font-mono font-bold">{phase7Monitor.unreadAlerts}</p>
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Historical defects remain visible in the detailed audits. New or worsened findings appear in Factory Alerts;
            ordinary later supplier-rate changes do not count as saved-batch cost errors. No automatic revaluation,
            historical write-off or accounting posting.
          </p>
        </>
      )}
    </div>
  );
}
