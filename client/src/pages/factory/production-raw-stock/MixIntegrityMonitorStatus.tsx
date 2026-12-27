import { formatDateTime } from "@/lib/format";
import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./MixIntegrityAuditResults.tsx
import { Button } from "@/components/ui/button";
import { Loader2, ShieldCheck } from "lucide-react";
import type { MixPhase7MonitorStatus } from "@/pages/factory/production-raw-stock/useMixIntegrityAuditState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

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
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div
      className="mb-4 space-y-3 rounded-xl border border-border/70 bg-muted/20 p-4"
      data-testid="mix-phase7-monitor-status"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{t("factory-raw.phase7AutomaticMix")}</p>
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
          {t("factory-raw.refreshStatus")}
        </Button>
      </div>
      {monitorRefreshError && <p className="text-xs text-destructive">{monitorRefreshError}</p>}
      {!phase7Monitor ? (
        <p className="text-xs text-muted-foreground">{t("factory-raw.checkingTheLastCompleted")}</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {phase7Monitor.monitoringEnabled
              ? t("factory-raw.daily0135Utc")
              : t("factory-raw.automaticCheckingDisabledIn")}
            .{" "}
            {phase7Monitor.initialized
              ? t("factory-raw.lastSuccessfulCheck", {
                  value: formatDateTime(phase7Monitor.lastSuccessAt ?? 0),
                })
              : t("factory-raw.awaitingTheFirstSuccessful")}
          </p>
          {phase7Monitor.stale && (
            <ErrorText role="alert" className="text-xs font-semibold text-destructive">
              {t("factory-raw.lastSuccessfulScanIs")}
            </ErrorText>
          )}
          {phase7Monitor.summary && (
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div>
                <p className="text-xs text-muted-foreground">{t("factory-raw.criticalFindings")}</p>
                <p className="font-mono font-bold">{phase7Monitor.summary.critical}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("factory-raw.warnings")}</p>
                <p className="font-mono font-bold">{phase7Monitor.summary.warning}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("factory-raw.evidenceReviews")}</p>
                <p className="font-mono font-bold">{phase7Monitor.summary.review}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("factory-raw.unreadMonitorAlerts")}</p>
                <p className="font-mono font-bold">{phase7Monitor.unreadAlerts}</p>
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("factory-raw.historicalDefectsRemainVisible")}</p>
        </>
      )}
    </div>
  );
}
