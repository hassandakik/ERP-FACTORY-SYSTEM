// Extracted from ./MergeHistoryCard.tsx
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2, AlertTriangle } from "lucide-react";
import type { MergeLogEntry } from "../types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

export function RestoreMergedItemDialog({
  historicalRestoreTarget,
  setHistoricalRestoreTarget,
  isHistoricalRestoring,
  handleHistoricalRestore,
}: {
  historicalRestoreTarget: MergeLogEntry | null;
  setHistoricalRestoreTarget: Dispatch<SetStateAction<MergeLogEntry | null>>;
  isHistoricalRestoring: boolean;
  handleHistoricalRestore: () => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <AlertDialog
      open={!!historicalRestoreTarget}
      onOpenChange={(open) => {
        if (!open) setHistoricalRestoreTarget(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("settings-data-tools.restoreThisItem")}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <p>
                {tNode("settings-data-tools.thisWillRestoreAs2", {
                  mergedItemName: <strong>{historicalRestoreTarget?.mergedItemName}</strong>,
                  mergedItemCode: historicalRestoreTarget?.mergedItemCode,
                })}
              </p>
              <p className="text-sm">
                {tNode("settings-data-tools.theItemWillReappear", {
                  keptItemName: <strong>{historicalRestoreTarget?.keptItemName}</strong>,
                })}
              </p>
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  {tNode("settings-data-tools.becauseThisMergeHappened", {
                    strong: <strong>{t("settings-data-tools.cannotBeRestoredAutomatically")}</strong>,
                    mergedItemName: <strong>{historicalRestoreTarget?.mergedItemName}</strong>,
                    keptItemName: <strong>{historicalRestoreTarget?.keptItemName}</strong>,
                  })}
                </AlertDescription>
              </Alert>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isHistoricalRestoring} data-testid="button-hist-restore-cancel">
            {t("settings-data-tools.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={voidAsync(handleHistoricalRestore)}
            disabled={isHistoricalRestoring}
            data-testid="button-hist-restore-confirm"
          >
            {isHistoricalRestoring ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                {t("settings-data-tools.restoring")}
              </>
            ) : (
              settingsDataToolsText("settings-data-tools.yesRestore")
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
