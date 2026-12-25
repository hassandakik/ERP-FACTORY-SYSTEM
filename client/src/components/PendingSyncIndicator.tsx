import { CloudOff, RefreshCw, AlertTriangle } from "lucide-react";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog, shellText, ShellMessage } from "@/i18n/catalog/shell";

interface PendingSyncIndicatorProps {
  className?: string;
}

export function PendingSyncIndicator({ className = "" }: PendingSyncIndicatorProps) {
  if (!OFFLINE_MODE_ENABLED) return null;
  return <PendingSyncIndicatorInner className={className} />;
}

function PendingSyncIndicatorInner({ className = "" }: PendingSyncIndicatorProps) {
  const { t, tNode } = useModuleTranslation(shellCatalog);
  const { isOnline, isSyncing, pendingCount, failedCount, conflictCount } = useConnectivity();

  const hasNothing = pendingCount === 0 && failedCount === 0 && conflictCount === 0;
  if (hasNothing) return null;

  return (
    <div className={`flex items-center gap-1.5 flex-wrap ${className}`}>
      {conflictCount > 0 && (
        <Link href="/conflicts">
          <Badge
            variant="outline"
            className="gap-1 border-warning-soft-border bg-warning-soft text-warning-soft-foreground text-[11px] cursor-pointer"
            data-testid="conflict-count-badge"
            title={t("shell.syncConflictsClick", {
              count: Number(conflictCount),
              conflictCount: String(conflictCount),
            })}
          >
            <AlertTriangle className="h-3 w-3" />
            {conflictCount} {conflictCount === 1 ? t("shell.conflict") : t("shell.conflictsLabel")}
          </Badge>
        </Link>
      )}

      {!isOnline && pendingCount > 0 && (
        <Badge
          variant="outline"
          className="gap-1 border-warning-soft-border bg-warning-soft text-warning-soft-foreground text-[11px]"
          data-testid="pending-sync-indicator"
          title={t("shell.actionsQueuedSync", { count: Number(pendingCount), pendingCount: String(pendingCount) })}
        >
          <CloudOff className="h-3 w-3" />
          {tNode("shell.queued", { pendingCount })}
        </Badge>
      )}

      {isOnline && isSyncing && (
        <Badge variant="info" className="gap-1 text-[11px]" data-testid="pending-sync-indicator">
          <RefreshCw className="h-3 w-3 animate-spin" />
          {tNode("shell.syncing", { value: pendingCount > 0 ? ` (${pendingCount})` : "" })}
        </Badge>
      )}

      {isOnline && !isSyncing && failedCount > 0 && (
        <Badge
          variant="outline"
          className="gap-1 border-destructive-soft-border bg-destructive-soft text-destructive-soft-foreground text-[11px]"
          data-testid="pending-sync-indicator"
          title={t("shell.syncFailuresCheck", { count: Number(failedCount), failedCount: String(failedCount) })}
        >
          <CloudOff className="h-3 w-3" />
          {tNode("shell.failed", { failedCount })}
        </Badge>
      )}

      {canSyncPending(isOnline, isSyncing, pendingCount, failedCount)}
    </div>
  );
}

function canSyncPending(isOnline: boolean, isSyncing: boolean, pendingCount: number, failedCount: number) {
  return (
    isOnline &&
    !isSyncing &&
    pendingCount > 0 &&
    failedCount === 0 && (
      <Badge
        variant="outline"
        className="gap-1 border-warning-soft-border bg-warning-soft text-warning-soft-foreground text-[11px]"
        data-testid="pending-sync-indicator"
        title={shellText("shell.actionsPendingSync", {
          count: Number(pendingCount),
          pendingCount: String(pendingCount),
        })}
      >
        <RefreshCw className="h-3 w-3" />
        <ShellMessage k="shell.pending" params={{ pendingCount }} />
      </Badge>
    )
  );
}
