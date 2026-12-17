import type { PrepProgress } from "../lib/offlinePrepBuildPacksHelpers";
// Extracted from ./OfflinePrepPanel.tsx to keep that module under the source-size cap.
import { AlertCircle, CheckCircle2, ChevronDown, Clock, Download, Loader2, RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { lockVerifiedOfflineReadVault } from "@/lib/offline/offlineReadCache";
import { OfflineWriteStatusPanel } from "@/components/OfflineWriteStatusPanel";
import { FactoryEdgeOperatorPanel } from "@/components/FactoryEdgeOperatorPanel";
import { FactoryEdgeConflictsPanel } from "@/components/FactoryEdgeConflictsPanel";
import { formatRelativeTime } from "./OfflinePrepPanelFormatRelativeTime";
import { OfflinePrepPackSummaryGrid } from "./OfflinePrepPackSummaryGrid";
import { OfflinePrepDatasetDetails } from "./OfflinePrepDatasetDetails";
import { useOfflinePrepPanelState } from "./useOfflinePrepPanelState";
import { voidAsync } from "@/lib/voidAsync";

type OfflinePrepReadiness = NonNullable<ReturnType<typeof useOfflinePrepPanelState>["readiness"]>;

function LastPreparedInfo({
  readiness,
  preparedAt,
}: {
  readiness: OfflinePrepReadiness;
  preparedAt: NonNullable<OfflinePrepReadiness["preparedAt"]>;
}) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Clock className="h-3.5 w-3.5" />
      <span>
        Last prepared: <span className="text-foreground font-medium">{formatRelativeTime(preparedAt)}</span>
      </span>
      {readiness.completedDatasets > 0 && (
        <span className="text-muted-foreground">
          · {readiness.completedDatasets}/{readiness.totalDatasets} datasets
        </span>
      )}
    </div>
  );
}

export function OfflinePrepPanelContent() {
  const offlinePrepPanelState = useOfflinePrepPanelState();
  const {
    isOnline,
    t,
    packs,
    readiness,
    progress,
    running,
    detailsOpen,
    setDetailsOpen,
    vaultPassphrase,
    setVaultPassphrase,
    protectedSnapshot,
    vaultUnlocked,
    setVaultUnlocked,
    handlePrepare,
    handleUnlock,
    statusBadge,
  } = offlinePrepPanelState;

  return (
    <div className="space-y-4">
      {/* Header row */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h3 className="font-semibold text-base">Offline Device Preparation</h3>
          <p className="text-sm text-muted-foreground mt-0.5">{t("offlineReads.intro")}</p>
        </div>
        {statusBadge()}
      </div>

      {/* Last prepared info */}
      {readiness && readiness.preparedAt && (
        <LastPreparedInfo readiness={readiness} preparedAt={readiness.preparedAt} />
      )}

      {/* Pack status grid (show after first prep) */}
      {readiness && readiness.preparedAt && Object.keys(readiness.packSummary).length > 0 && (
        <OfflinePrepPackSummaryGrid packs={packs} readiness={readiness} />
      )}

      {/* Encrypted snapshot vault: never store the passphrase or bypass live auth. */}
      <div className="rounded-md border p-3 space-y-2">
        <label htmlFor="offline-vault-passphrase" className="text-sm font-medium">
          {t("offlineVault.passphraseLabel")}
        </label>
        <Input
          id="offline-vault-passphrase"
          type="password"
          autoComplete="new-password"
          value={vaultPassphrase}
          onChange={(event) => setVaultPassphrase(event.target.value)}
          placeholder={t("offlineVault.passphrasePlaceholder")}
          disabled={running}
        />
        <p className="text-xs text-muted-foreground">{t("offlineVault.passphraseHelp")}</p>
        {readiness?.ready && protectedSnapshot && (
          <div className="flex flex-wrap items-center gap-2">
            {vaultUnlocked ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  lockVerifiedOfflineReadVault();
                  setVaultUnlocked(false);
                }}
              >
                {t("offlineVault.lock")}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={vaultPassphrase.length < 12}
                onClick={voidAsync(handleUnlock)}
              >
                {t("offlineVault.unlock")}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Action button */}
      <Button
        onClick={voidAsync(handlePrepare)}
        disabled={running || !isOnline}
        className="w-full sm:w-auto"
        data-testid="button-prepare-offline"
      >
        {running ? (
          <>
            <Loader2 className="h-4 w-4 me-2 animate-spin" />
            Preparing…
          </>
        ) : readiness?.ready ? (
          <>
            <RefreshCw className="h-4 w-4 me-2" />
            Update offline data
          </>
        ) : (
          <>
            <Download className="h-4 w-4 me-2" />
            Prepare this device for offline use
          </>
        )}
      </Button>

      {!isOnline && (
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <WifiOff className="h-3 w-3" />
          You must be online to download offline data.
        </p>
      )}

      {/* Progress section */}
      {progress && progress.phase !== "idle" && (
        <div className="space-y-3 rounded-md border p-4">
          {/* Progress bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span className="truncate max-w-[70%]">{progress.currentLabel}</span>
              <span>{progress.percent}%</span>
            </div>
            <Progress value={progress.percent} className="h-2" />
            <div className="flex gap-4 text-xs text-muted-foreground">
              <span>{progress.completedDatasets} completed</span>
              {progress.failedDatasets > 0 && (
                <span className="text-destructive">{progress.failedDatasets} failed</span>
              )}
              <span>of {progress.totalDatasets} datasets</span>
            </div>
          </div>

          {/* Final status banner */}
          {(progress.phase === "done" || progress.phase === "error") && renderPreparationOutcome(progress, t)}

          {/* Dataset detail list */}
          {progress.results.length > 0 && (
            <OfflinePrepDatasetDetails
              detailsOpen={detailsOpen}
              setDetailsOpen={setDetailsOpen}
              packs={packs}
              progress={progress}
            />
          )}

          {/* Errors */}
          {progress.errors.length > 0 && (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 space-y-1">
              <p className="text-xs font-semibold text-destructive">Errors ({progress.errors.length})</p>
              {progress.errors.map((e, i) => (
                <p key={i} className="text-xs text-muted-foreground">
                  {e}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      <OfflineWriteStatusPanel />

      <FactoryEdgeOperatorPanel />

      <FactoryEdgeConflictsPanel />

      {/* Pages that still need server */}
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="sm" className="text-xs gap-1 h-7 px-2 text-muted-foreground">
            <ChevronDown className="h-3 w-3" />
            Which pages still need internet?
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mt-2 rounded-md border bg-muted/30 p-3 space-y-3 text-xs text-muted-foreground">
            <div>
              <p className="font-medium text-foreground mb-1">{t("offlineReads.writeLimitTitle")}</p>
              <p>{t("offlineReads.writeLimitDetail")}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">Features that truly require internet:</p>
              <ul className="list-disc list-inside space-y-1">
                <li>Excel / PDF exports — files are generated server-side</li>
                <li>Payroll processing — complex server-side calculations</li>
                <li>Chat &amp; notifications — real-time only</li>
                <li>First login — a valid session must already exist</li>
              </ul>
            </div>
            <p>{t("offlineReads.exactCoverageDetail")}</p>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

function renderPreparationOutcome(progress: PrepProgress, t: ReturnType<typeof useOfflinePrepPanelState>["t"]) {
  return (
    <div
      className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
        progress.phase === "done" && progress.failedDatasets === 0
          ? "bg-success-soft border border-success-soft-border text-success-soft-foreground"
          : "bg-warning-soft border border-warning-soft-border text-warning-soft-foreground"
      }`}
    >
      {progress.phase === "done" && progress.failedDatasets === 0 ? (
        <CheckCircle2 className="h-4 w-4 shrink-0" />
      ) : (
        <AlertCircle className="h-4 w-4 shrink-0" />
      )}
      <span>
        {progress.phase === "done" && progress.failedDatasets === 0
          ? t("offlineReads.preparedDetail")
          : t("offlineReads.incompleteDetail")}
      </span>
    </div>
  );
}
