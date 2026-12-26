// Extracted from ./OfflinePrepPanel.tsx to keep that module under the source-size cap.
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { OfflinePrepDatasetDetails } from "./OfflinePrepDatasetDetails";
import type { useOfflinePrepPanelState } from "./useOfflinePrepPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

export function PreparationProgress({ state }: { state: ReturnType<typeof useOfflinePrepPanelState> }) {
  const { tNode: mtNode } = useModuleTranslation(offlineWorkspaceCatalog);

  const { progress, detailsOpen, setDetailsOpen, packs, t } = state;
  return (
    <>
      {progress && progress.phase !== "idle" && (
        <div className="space-y-3 rounded-md border p-4">
          {/* Progress bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span className="truncate max-w-[70%]">{progress.currentLabel}</span>
              <span>{progress.percent}%</span>
            </div>
            <Progress aria-label={progress.currentLabel} value={progress.percent} className="h-2" />
            <div className="flex gap-4 text-xs text-muted-foreground">
              <span>
                {mtNode("offline-workspace.offlinePrepPanelContent.completed", {
                  completedDatasets: progress.completedDatasets,
                })}
              </span>
              {progress.failedDatasets > 0 && (
                <span className="text-destructive">
                  {mtNode("offline-workspace.offlinePrepPanelContent.failed", {
                    failedDatasets: progress.failedDatasets,
                  })}
                </span>
              )}
              {!!progress.skippedDatasets && (
                <span>
                  {mtNode("offline-workspace.offlinePrepPanelContent.notAuthorized", {
                    skippedDatasets: progress.skippedDatasets,
                  })}
                </span>
              )}
              <span>
                {mtNode("offline-workspace.offlinePrepPanelContent.ofDatasets", {
                  totalDatasets: progress.totalDatasets,
                })}
              </span>
            </div>
          </div>

          <PreparationFinalStatus progress={progress} t={t} />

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
              <p className="text-xs font-semibold text-destructive">
                {mtNode("offline-workspace.offlinePrepPanelContent.errors", { count: progress.errors.length })}
              </p>
              {progress.errors.map((e, i) => (
                <p key={i} className="text-xs text-muted-foreground">
                  {e}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function PreparationFinalStatus({
  progress,
  t,
}: {
  progress: NonNullable<ReturnType<typeof useOfflinePrepPanelState>["progress"]>;
  t: ReturnType<typeof useOfflinePrepPanelState>["t"];
}) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const complete = progress.phase === "done" && progress.failedDatasets === 0;
  return (
    <>
      {/* Final status banner */}
      {(progress.phase === "done" || progress.phase === "error" || progress.phase === "cancelled") && (
        <div
          className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
            complete
              ? "bg-success-soft border border-success-soft-border text-success-soft-foreground"
              : "bg-warning-soft border border-warning-soft-border text-warning-soft-foreground"
          }`}
        >
          {complete ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>
            {complete
              ? t("offlineReads.preparedDetail")
              : progress.phase === "cancelled"
                ? mt("offline-workspace.preparationCancelledThePreviou")
                : t("offlineReads.incompleteDetail")}
          </span>
        </div>
      )}
    </>
  );
}
