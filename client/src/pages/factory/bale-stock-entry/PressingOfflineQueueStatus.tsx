import { CloudOff, Cloud, RefreshCw, CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PressingQueueSnapshot } from "../pressing-scanner/usePressingOfflineSync";
import type { PressingQueuedScan } from "../pressing-scanner/pressingOfflineQueue";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { factoryScanStateLabel } from "@/pages/factory/scanner/scannerFeedback";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

function timeLabel(row: PressingQueuedScan): string {
  const recorded = row.receipt?.confirmedAt || row.payload.deviceCapturedAt;
  try {
    return new Date(recorded).toLocaleString("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      timeZone: PRESSING_TIME_ZONE,
    });
  } catch {
    return recorded;
  }
}

export default function PressingOfflineQueueStatus({
  snapshot,
  retryNow,
}: {
  snapshot: PressingQueueSnapshot;
  retryNow: () => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const outstanding = snapshot.pending + snapshot.syncing;
  return (
    <Card data-testid="pressing-offline-queue" className="min-w-0">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {snapshot.online ? <Cloud className="h-5 w-5" /> : <CloudOff className="h-5 w-5" />}
            {t("factory-production.pressingScanSync")}
          </CardTitle>
          <Badge variant={snapshot.online ? "secondary" : "outline"}>
            {snapshot.online ? t("factory-production.internetDetected") : t("factory-production.offline")}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <PressingScanSyncTotalsSection snapshot={snapshot} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{t("factory-production.pendingScansAreNot")}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!snapshot.online || outstanding === 0}
            onClick={() => void retryNow()}
          >
            <RefreshCw className="me-2 h-4 w-4" />
            {t("factory-production.retryPending")}
          </Button>
        </div>
        {snapshot.error && (
          <p role="alert" className="rounded-md border border-warning-soft-border bg-warning-soft p-2 text-sm">
            <AlertTriangle className="me-1 inline h-4 w-4" />
            {snapshot.error}
          </p>
        )}
        {outstanding > 0 && (
          <p role="status" className="rounded-md bg-warning-soft p-2 text-sm">
            {tNode("factory-production.scansSavedOnThis", { count: Number(outstanding), outstanding })}
          </p>
        )}
        {snapshot.items.length > 0 && (
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("factory-production.recentScansOnThis")}</p>
            <div
              className="max-h-64 space-y-2 overflow-y-auto"
              aria-label={t("factory-production.recentPressingScanStatuses")}
            >
              {snapshot.items.slice(0, 12).map((row) => (
                <div key={row.requestId} className="rounded-md border p-2 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong className="break-all">{row.barcode}</strong>
                    <span
                      className={
                        row.state === "confirmed"
                          ? "text-success-soft-foreground"
                          : row.state === "rejected"
                            ? "text-destructive-soft-foreground"
                            : "text-warning-soft-foreground"
                      }
                    >
                      {row.state === "confirmed" ? (
                        <CheckCircle2 className="me-1 inline h-4 w-4" />
                      ) : row.state === "rejected" ? (
                        <AlertTriangle className="me-1 inline h-4 w-4" />
                      ) : (
                        <Clock className="me-1 inline h-4 w-4" />
                      )}
                      {factoryScanStateLabel(row.state)}
                    </span>
                  </div>
                  <BeirutNote row={row} />
                  {row.lastError && <p className="text-xs text-muted-foreground">{row.lastError}</p>}
                  {row.receipt && (
                    <p className="text-xs">
                      {tNode("factory-production.serverRecordCountedOnce", { id: row.receipt.id })}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("factory-production.scansAreStoredOn")}</p>
      </CardContent>
    </Card>
  );
}

function PressingScanSyncTotalsSection({ snapshot }: { snapshot: PressingQueueSnapshot }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={t("factory-production.pressingScanSyncTotals")}>
      <div className="rounded-md border p-2 text-center">
        <p className="font-semibold text-warning-soft-foreground">{snapshot.pending}</p>
        <p className="text-xs text-muted-foreground">{t("factory-production.pending")}</p>
      </div>
      <div className="rounded-md border p-2 text-center">
        <p className="font-semibold">{snapshot.syncing}</p>
        <p className="text-xs text-muted-foreground">{t("factory-production.sending")}</p>
      </div>
      <div className="rounded-md border p-2 text-center">
        <p className="font-semibold text-success-soft-foreground">{snapshot.confirmed}</p>
        <p className="text-xs text-muted-foreground">{t("factory-production.receiptsSaved")}</p>
      </div>
      <div className="rounded-md border p-2 text-center">
        <p className="font-semibold text-destructive-soft-foreground">{snapshot.rejected}</p>
        <p className="text-xs text-muted-foreground">{t("factory-production.rejected")}</p>
      </div>
    </div>
  );
}

function BeirutNote({ row }: { row: PressingQueuedScan }) {
  const { tNode, t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("factory-production.beirut", {
        timeLabel: timeLabel(row),
        value: row.receipt ? ` ${t("factory-production.kg4", { weightKg: String(row.receipt.weightKg) })}` : "",
      })}
    </p>
  );
}
