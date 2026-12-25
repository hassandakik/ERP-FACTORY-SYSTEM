import { CloudOff, RefreshCw, AlertTriangle } from "lucide-react";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog, panelsText, PanelsMessage } from "@/i18n/catalog/panels";

interface PendingSyncIndicatorProps {
  className?: string;
}

export function PendingSyncIndicator({ className = "" }: PendingSyncIndicatorProps) {
  if (!OFFLINE_MODE_ENABLED) return null;
  return <PendingSyncIndicatorInner className={className} />;
}

function PendingSyncIndicatorInner({ className = "" }: PendingSyncIndicatorProps) {
  const { t, tNode } = useModuleTranslation(panelsCatalog);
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
            title={t("panels.syncConflictsClick", {
              count: Number(conflictCount),
              conflictCount: String(conflictCount),
            })}
          >
            <AlertTriangle className="h-3 w-3" />
            {conflictCount} {conflictCount === 1 ? t("panels.conflict") : t("panels.conflictsLabel")}
          </Badge>
        </Link>
      )}

      {!isOnline && pendingCount > 0 && (
        <Badge
          variant="outline"
          className="gap-1 border-warning-soft-border bg-warning-soft text-warning-soft-foreground text-[11px]"
          data-testid="pending-sync-indicator"
          title={t("panels.actionsQueuedSync", { count: Number(pendingCount), pendingCount: String(pendingCount) })}
        >
          <CloudOff className="h-3 w-3" />
          {tNode("panels.queued", { pendingCount })}
        </Badge>
      )}

      {isOnline && isSyncing && (
        <Badge variant="info" className="gap-1 text-[11px]" data-testid="pending-sync-indicator">
          <RefreshCw className="h-3 w-3 animate-spin" />
          {tNode("panels.syncing", { value: pendingCount > 0 ? ` (${pendingCount})` : "" })}
        </Badge>
      )}

      {isOnline && !isSyncing && failedCount > 0 && (
        <Badge
          variant="outline"
          className="gap-1 border-destructive-soft-border bg-destructive-soft text-destructive-soft-foreground text-[11px]"
          data-testid="pending-sync-indicator"
          title={t("panels.syncFailuresCheck", { count: Number(failedCount), failedCount: String(failedCount) })}
        >
          <CloudOff className="h-3 w-3" />
          {tNode("panels.failed", { failedCount })}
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
        title={panelsText("panels.actionsPendingSync", {
          count: Number(pendingCount),
          pendingCount: String(pendingCount),
        })}
      >
        <RefreshCw className="h-3 w-3" />
        <PanelsMessage k="panels.pending" params={{ pendingCount }} />
      </Badge>
    )
  );
}
