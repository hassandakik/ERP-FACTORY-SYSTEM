import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { ShieldAlert, AlertTriangle, Loader2, ShieldCheck, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { BackupStatus } from "./ExportCenterTypes";
import { RunRow } from "./BackupRunRow";
import { voidAsync } from "@/lib/voidAsync";

export function BackupStatusCard({
  status,
  onRefresh,
  isRefreshing,
}: {
  status: BackupStatus;
  onRefresh: () => void;
  isRefreshing: boolean;
}) {
  const { toast } = useToast();
  const [dismissing, setDismissing] = useState(false);

  const hasAnyRun = status.recentRuns.length > 0;
  const latestRun = status.latestRun ?? status.recentRuns[0] ?? null;
  const now = Date.now();
  const stuckRuns = status.recentRuns.filter(
    (r) => r.status === "running" && now - new Date(r.startedAt).getTime() > 5 * 60 * 1000
  );
  const hasRunning = status.recentRuns.some((r) => r.status === "running");

  const dismissStuck = async () => {
    setDismissing(true);
    try {
      const data = await (await apiRequest("POST", "/api/export/cleanup-stuck-runs")).json();
      toast({
        title:
          data.cleared > 0
            ? `Dismissed ${data.cleared} stalled run${data.cleared === 1 ? "" : "s"}`
            : "No stalled runs found",
        description: data.cleared > 0 ? "They are now marked as failed." : undefined,
      });
      onRefresh();
    } catch (e) {
      toast({ variant: "destructive", title: "Dismiss failed", description: getErrorDetails(e).message });
    } finally {
      setDismissing(false);
    }
  };

  const latestStatus = status.recentRuns[0]?.status;
  const headerIcon = () => {
    if (stuckRuns.length) return <AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />;
    if (hasRunning) return <Loader2 className="h-4 w-4 animate-spin text-blue-500" />;
    if (!hasAnyRun) return <ShieldAlert className="h-4 w-4 text-muted-foreground" />;
    if (latestStatus === "success") return <ShieldCheck className="h-4 w-4 text-success-soft-foreground" />;
    if (latestStatus === "partial_failed") return <AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />;
    if (latestStatus === "failed") return <ShieldAlert className="h-4 w-4 text-destructive" />;
    return <ShieldCheck className="h-4 w-4 text-muted-foreground" />;
  };
  const renderCardDescription = () => <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            {headerIcon()}
            Backup status
          </CardTitle>
          <div className="flex items-center gap-1">
            {stuckRuns.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={voidAsync(dismissStuck)}
                disabled={dismissing}
                data-testid="button-dismiss-stuck-runs"
                className="text-xs h-8"
              >
                {dismissing ? <Loader2 className="h-3 w-3 animate-spin me-1" /> : <XCircle className="h-3 w-3 me-1" />}
                Dismiss stalled
              </Button>
            )}
            <Button
              aria-label="Refresh"
              size="icon"
              variant="ghost"
              onClick={onRefresh}
              disabled={isRefreshing}
              data-testid="button-refresh-backup-status"
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>
        <CardDescription>
          {stuckRuns.length > 0
            ? `${stuckRuns.length} stalled run${stuckRuns.length === 1 ? "" : "s"} need attention`
            : hasRunning
              ? "A backup is currently in progress"
              : latestRun
                ? "Latest export activity"
                : "No exports have run yet"}
        </CardDescription>
      </CardHeader>;
  return (
    <Card data-testid="card-backup-status">
      {renderCardDescription()}
      <CardContent className="space-y-4">
        {/* Configuration issues */}
        {status.issues.length > 0 && (
          <div className="rounded-md border border-warning-soft-border bg-warning-soft p-3 space-y-1">
            <p className="text-xs font-medium text-warning-soft-foreground flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5" />
              {status.issues.length === 1 ? "1 issue" : `${status.issues.length} issues`} blocking automatic send
            </p>
            <ul className="space-y-0.5">
              {status.issues.map((issue, i) => (
                <li key={i} className="text-xs text-warning-soft-foreground flex items-start gap-1.5">
                  <span className="shrink-0 mt-0.5">•</span>
                  {issue}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Latest run */}
        {latestRun ? (
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Latest run</p>
            <RunRow run={latestRun} />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Start an export above to see its status here.</p>
        )}
      </CardContent>
    </Card>
  );
}
