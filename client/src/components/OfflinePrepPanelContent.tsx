// Extracted from ./OfflinePrepPanel.tsx to keep that module under the source-size cap.
import { ChevronDown, Clock, Download, Loader2, RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { lockVerifiedOfflineReadVault } from "@/lib/offline/offlineReadCache";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { OfflineWriteStatusPanel } from "@/components/OfflineWriteStatusPanel";
import { FactoryEdgeOperatorPanel } from "@/components/FactoryEdgeOperatorPanel";
import { FactoryEdgeConflictsPanel } from "@/components/FactoryEdgeConflictsPanel";
import { formatRelativeTime } from "./OfflinePrepPanelFormatRelativeTime";
import { OfflinePrepPackSummaryGrid } from "./OfflinePrepPackSummaryGrid";
import { useOfflinePrepPanelState } from "./useOfflinePrepPanelState";
import { voidAsync } from "@/lib/voidAsync";
import { OfflineAutomaticPreparationCard } from "./OfflineAutomaticPreparationCard";
import { OfflinePreparationScopeSelector } from "./OfflinePreparationScopeSelector";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import { PreparationProgress } from "./OfflinePreparationOutcome";

type OfflinePrepReadiness = NonNullable<ReturnType<typeof useOfflinePrepPanelState>["readiness"]>;

function LastPreparedInfo({
  readiness,
  preparedAt,
}: {
  readiness: OfflinePrepReadiness;
  preparedAt: NonNullable<OfflinePrepReadiness["preparedAt"]>;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(offlineWorkspaceCatalog);

  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Clock className="h-3.5 w-3.5" />
      <span>
        {mt("offline-workspace.offlinePrepPanelContent.lastPrepared")}{" "}
        <span className="text-foreground font-medium">{formatRelativeTime(preparedAt)}</span>
      </span>
      {readiness.completedDatasets > 0 && (
        <span className="text-muted-foreground">
          {mtNode("offline-workspace.offlinePrepPanelContent.datasets", {
            completedDatasets: readiness.completedDatasets,
            totalDatasets: readiness.totalDatasets,
          })}
        </span>
      )}
    </div>
  );
}

export function OfflinePrepPanelContent() {
  const { t: mt, tNode: mtNode } = useModuleTranslation(offlineWorkspaceCatalog);

  const offlinePrepPanelState = useOfflinePrepPanelState();
  const {
    isOnline,
    t,
    packs,
    readiness,
    running,
    vaultPassphrase,
    setVaultPassphrase,
    protectedSnapshot,
    vaultUnlocked,
    setVaultUnlocked,
    handlePrepare,
    handleUnlock,
    cancelPreparation,
    preparationLedger,
    statusBadge,
  } = offlinePrepPanelState;

  return (
    <div className="space-y-4">
      {/* Header row */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h3 className="font-semibold text-base">
            {mt("offline-workspace.offlinePrepPanelContent.offlineDevicePreparation")}
          </h3>
          <p className="text-sm text-muted-foreground mt-0.5">{t("offlineReads.intro")}</p>
        </div>
        {statusBadge()}
      </div>

      <PreparedPackStatus readiness={readiness} packs={packs} />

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

      <OfflinePreparationScopeSelector disabled={running || !isOnline} />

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
            {mt("offline-workspace.offlinePrepPanelContent.preparing")}
          </>
        ) : readiness?.ready ? (
          <>
            <RefreshCw className="h-4 w-4 me-2" />
            {mt("offline-workspace.offlinePrepPanelContent.updateOfflineData")}
          </>
        ) : (
          <>
            <Download className="h-4 w-4 me-2" />
            {mt("offline-workspace.offlinePrepPanelContent.prepareThisDeviceForOfflineUse")}
          </>
        )}
      </Button>
      {running && (
        <Button type="button" variant="outline" onClick={cancelPreparation}>
          {mt("offline-workspace.offlinePrepPanelContent.cancelPreparation")}
        </Button>
      )}

      {!isOnline && (
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <WifiOff className="h-3 w-3" />
          {mt("offline-workspace.offlinePrepPanelContent.youMustBeOnlineToDownload")}
        </p>
      )}

      <OfflineAutomaticPreparationCard />

      {preparationLedger && (
        <section
          className="rounded-md border p-3 space-y-2"
          aria-label={mt("offline-workspace.offlinePrepPanelContent.preparedOfflineScopes")}
        >
          <div>
            <h4 className="text-sm font-semibold">
              {mt("offline-workspace.offlinePrepPanelContent.preparedOfflineScopes")}
            </h4>
            <p className="text-xs text-muted-foreground">
              {mtNode("offline-workspace.offlinePrepPanelContent.capturedExpires", {
                capturedAt: formatDateTime(preparationLedger.capturedAt),
                expiresAt: formatDateTime(preparationLedger.expiresAt),
              })}
            </p>
          </div>
          <div className="max-h-48 overflow-y-auto space-y-1">
            {preparationLedger.scopes.map((scope) => (
              <div key={`${scope.packId}:${scope.datasetId}`} className="text-xs flex justify-between gap-3">
                <span className="truncate">{scope.label}</span>
                <span className="text-muted-foreground text-end">
                  {scope.completeness === "complete"
                    ? mt("offline-workspace.recordsComplete2", { recordCount: scope.recordCount })
                    : mt("offline-workspace.notAuthorized")}
                  <span className="block font-mono text-xs break-all">{scope.url}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <PreparationProgress state={offlinePrepPanelState} />

      {OFFLINE_MODE_ENABLED && (
        <>
          <OfflineWriteStatusPanel />
          <FactoryEdgeOperatorPanel />
          <FactoryEdgeConflictsPanel />
        </>
      )}

      {/* Pages that still need server */}
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="sm" className="text-xs gap-1 h-7 px-2 text-muted-foreground">
            <ChevronDown className="h-3 w-3" />
            {mt("offline-workspace.offlinePrepPanelContent.whichPagesStillNeedInternet")}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mt-2 rounded-md border bg-muted/30 p-3 space-y-3 text-xs text-muted-foreground">
            <div>
              <p className="font-medium text-foreground mb-1">{t("offlineReads.writeLimitTitle")}</p>
              <p>{t("offlineReads.writeLimitDetail")}</p>
            </div>
            <FeaturesThatTrulyRequireInternetSection />
            <p>{t("offlineReads.exactCoverageDetail")}</p>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

function FeaturesThatTrulyRequireInternetSection() {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <div>
      <p className="font-medium text-foreground mb-1">
        {mt("offline-workspace.offlinePrepPanelContent.featuresThatTrulyRequireInternet")}
      </p>
      <ul className="list-disc list-inside space-y-1">
        <li>{mt("offline-workspace.offlinePrepPanelContent.excelPdfExportsFilesAreGenerated")}</li>
        <li>{mt("offline-workspace.offlinePrepPanelContent.payrollProcessingComplexServerSideCalculations")}</li>
        <li>{mt("offline-workspace.offlinePrepPanelContent.chatNotificationsRealTimeOnly")}</li>
        <li>{mt("offline-workspace.offlinePrepPanelContent.firstLoginAValidSessionMust")}</li>
      </ul>
    </div>
  );
}

function PreparedPackStatus({
  readiness,
  packs,
}: Pick<ReturnType<typeof useOfflinePrepPanelState>, "readiness" | "packs">) {
  return (
    <>
      {" "}
      {/* Last prepared info */}
      {readiness && readiness.preparedAt && (
        <LastPreparedInfo readiness={readiness} preparedAt={readiness.preparedAt} />
      )}
      {/* Pack status grid (show after first prep) */}
      {readiness && readiness.preparedAt && Object.keys(readiness.packSummary).length > 0 && (
        <OfflinePrepPackSummaryGrid packs={packs} readiness={readiness} />
      )}
    </>
  );
}
