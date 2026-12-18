import type { PrepProgress } from "../lib/offlinePrepBuildPacksHelpers";
// Extracted from ./OfflinePrepPanel.tsx to keep that module under the source-size cap.
import { AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { formatRelativeTime } from "./OfflinePrepPanelFormatRelativeTime";
import type { useOfflinePrepPanelState } from "./useOfflinePrepPanelState";
type OfflinePrepReadiness = NonNullable<ReturnType<typeof useOfflinePrepPanelState>["readiness"]>;

export function LastPreparedInfo({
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

export function renderPreparationOutcome(progress: PrepProgress, t: ReturnType<typeof useOfflinePrepPanelState>["t"]) {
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
          : progress.phase === "cancelled"
            ? "Preparation cancelled. The previous valid offline data was kept."
            : t("offlineReads.incompleteDetail")}
      </span>
    </div>
  );
}
